import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireActiveDealer: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  documents: [] as Record<string, unknown>[],
  dealerFilters: [] as string[],
  auditError: null as { message: string } | null,
  reportError: null as { message: string } | null,
  cleanupError: null as { message: string } | null,
  upload: vi.fn(),
  remove: vi.fn(),
  reportInsert: vi.fn(),
  reportDelete: vi.fn(),
  auditInsert: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  decryptPii: () => "999999992"
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createSupabaseAdminClient }));

import { GET } from "@/app/api/ncf/export606/route";

const dealerA = "d9444444-4444-4444-8444-444444444441";
const dealerB = "d9444444-4444-4444-8444-444444444442";
const validId = "d9444444-4444-4444-8444-444444444401";
const excludedId = "d9444444-4444-4444-8444-444444444402";

function validDocument(id = validId) {
  return {
    id, dealer_id: dealerA, supplier_name: "Proveedor", supplier_document_enc: "encrypted",
    supplier_document_type: 1, ncf: "B0100000001", modified_ncf: null, issue_date: "2026-09-20",
    expense_type: 2, currency: "DOP", exchange_rate: 1, amount_services: 100, amount_goods: 0,
    itbis_facturado: 18, itbis_proportionality: 0, itbis_to_cost: 0, itbis_perceived: 0,
    isr_perceived: 0, isc: 0, other_taxes: 0, legal_tip: 0, default_payment_form: 4,
    ecf_status: "not_applicable", source_file_path: "dealer/invoice.pdf", record_status: "active"
  };
}

function request(query: string, dealerId = dealerA) {
  mocks.requireActiveDealer.mockResolvedValue({
    dealer: { id: dealerId },
    profile: { id: "d9444444-4444-4444-8444-444444444499", role: "manager" }
  });
  return GET(new NextRequest(`http://localhost/api/ncf/export606?${query}`));
}

function setup() {
  const serverFrom = vi.fn((table: string) => {
    const query: Record<string, (...args: unknown[]) => unknown> = {};
    for (const method of ["select", "gte", "lt", "order"]) query[method] = () => query;
    query.eq = (...args: unknown[]) => {
      const [column, value] = args;
      if (column === "dealer_id") mocks.dealerFilters.push(`${table}:${String(value)}`);
      return query;
    };
    query.maybeSingle = async () => ({ data: { issuer_document: "999999992" }, error: null });
    query.range = async () => ({ data: table === "supplier_tax_documents" ? mocks.documents : [], error: null });
    return query;
  });
  mocks.createSupabaseServerClient.mockResolvedValue({ from: serverFrom });

  mocks.reportInsert.mockImplementation(async () => ({ error: mocks.reportError }));
  mocks.reportDelete.mockResolvedValue({ error: null });
  mocks.auditInsert.mockImplementation(async () => ({ error: mocks.auditError }));
  mocks.upload.mockResolvedValue({ error: null });
  mocks.remove.mockImplementation(async () => ({ error: mocks.cleanupError }));
  const adminFrom = vi.fn((table: string) => ({
    insert: table === "audit_logs" ? mocks.auditInsert : mocks.reportInsert,
    delete: () => ({
      eq: (_column: string, _value: string) => table === "supplier_tax_606_reports" ? mocks.reportDelete() : Promise.resolve({ error: null })
    })
  }));
  mocks.createSupabaseAdminClient.mockReturnValue({
    from: adminFrom,
    storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) }
  });
  return { serverFrom, adminFrom };
}

describe("GET /api/ncf/export606", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.documents = [validDocument()];
    mocks.dealerFilters = [];
    mocks.auditError = null;
    mocks.reportError = null;
    mocks.cleanupError = null;
  });

  it("vincula la huella de preview al dealer y al período sin alterar el SHA del TXT", async () => {
    setup();
    const a = await request("period=202609&preview=1", dealerA);
    const bodyA = await a.json();
    const b = await request("period=202609&preview=1", dealerB);
    const bodyB = await b.json();

    expect(bodyA.sha256).toBe(bodyB.sha256);
    expect(bodyA.confirmation_sha256).not.toBe(bodyB.confirmation_sha256);
    expect(mocks.dealerFilters).toContain(`supplier_tax_documents:${dealerA}`);
    expect(mocks.dealerFilters).toContain(`supplier_tax_documents:${dealerB}`);
  });

  it("rechaza una confirmación obsoleta si cambian motivos aunque el TXT sea idéntico", async () => {
    const { adminFrom } = setup();
    const broken = { ...validDocument(excludedId), supplier_document_enc: null, source_file_path: null };
    mocks.documents = [validDocument(), broken];
    const preview = await request(`period=202609&preview=1&exclude=${excludedId}`);
    const body = await preview.json();
    expect(body.excluded[0].issues).toHaveLength(2);

    mocks.documents = [validDocument(), { ...broken, expense_type: 12 }];
    const changedPreview = await request(`period=202609&preview=1&exclude=${excludedId}`);
    const changedBody = await changedPreview.json();
    expect(changedBody.sha256).toBe(body.sha256);
    expect(changedBody.confirmation_sha256).not.toBe(body.confirmation_sha256);
    const response = await request(`period=202609&expected_sha256=${body.sha256}&expected_confirmation_sha256=${body.confirmation_sha256}&exclude=${excludedId}`);

    expect(response.status).toBe(409);
    expect(adminFrom).not.toHaveBeenCalled();
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("requiere confirmación de preview y no exporta si falta", async () => {
    setup();
    const response = await request("period=202609&expected_sha256=" + "a".repeat(64));

    expect(response.status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.auditInsert).not.toHaveBeenCalled();
  });

  it("falla antes de subir cualquier objeto si no se guarda la evidencia", async () => {
    setup();
    const preview = await request("period=202609&preview=1");
    const body = await preview.json();
    mocks.auditError = { message: "audit unavailable" };

    const response = await request(`period=202609&expected_sha256=${body.sha256}&expected_confirmation_sha256=${body.confirmation_sha256}`);

    expect(response.status).toBe(500);
    expect(await response.text()).toContain("evidencia");
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({ dealer_id: dealerA, actor_id: "d9444444-4444-4444-8444-444444444499" }));
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.reportInsert).not.toHaveBeenCalled();
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("guarda evidencia antes de subir y registrar; elimina el objeto si falla el reporte", async () => {
    setup();
    const preview = await request("period=202609&preview=1");
    const body = await preview.json();
    mocks.reportError = { message: "database failure" };

    const response = await request(`period=202609&expected_sha256=${body.sha256}&expected_confirmation_sha256=${body.confirmation_sha256}`);

    expect(response.status).toBe(500);
    expect(response.headers.get("Content-Type")).not.toContain("text/plain");
    expect(mocks.auditInsert).toHaveBeenCalledWith(expect.objectContaining({
      meta: expect.objectContaining({ event: "export_606_artifact_prepared" })
    }));
    expect(mocks.auditInsert.mock.invocationCallOrder[0]).toBeLessThan(mocks.upload.mock.invocationCallOrder[0]!);
    expect(mocks.upload.mock.invocationCallOrder[0]).toBeLessThan(mocks.reportInsert.mock.invocationCallOrder[0]!);
    expect(mocks.remove).toHaveBeenCalledOnce();
  });

  it("devuelve fallo y deja señal operativa si falla limpiar un objeto sin reporte", async () => {
    setup();
    const preview = await request("period=202609&preview=1");
    const body = await preview.json();
    mocks.reportError = { message: "database failure" };
    mocks.cleanupError = { message: "storage failure" };
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await request(`period=202609&expected_sha256=${body.sha256}&expected_confirmation_sha256=${body.confirmation_sha256}`);

    expect(response.status).toBe(500);
    expect(await response.text()).toContain("limpieza");
    expect(response.headers.get("Content-Type")).not.toContain("text/plain");
    expect(errorSpy).toHaveBeenCalledWith("No se pudo limpiar el objeto 606 preparado tras fallar el registro del reporte.", { reportId: expect.any(String) });
    errorSpy.mockRestore();
  });
});
