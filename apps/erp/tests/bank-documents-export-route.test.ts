import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());

const { requireActiveDealerMock, createSupabaseServerClientMock, loadBankDocumentsMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  loadBankDocumentsMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@/lib/bank-documents-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bank-documents-server")>()),
  loadBankDocuments: loadBankDocumentsMock
}));

import { GET } from "@/app/api/finance/documents/export/route";

const url = (query = "") => new Request(`https://erp.example.test/api/finance/documents/export${query}`);

describe("exportación de cheques y transferencias", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createSupabaseServerClientMock.mockResolvedValue({});
  });

  it("niega el acceso a roles sin Finanzas antes de consultar", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "sales", dealer_id: "dealer-1" } });
    expect((await GET(url())).status).toBe(403);
    expect(loadBankDocumentsMock).not.toHaveBeenCalled();
  });

  it.each(["?kind=otro", "?status=otro", "?from=2026-02-30", "?from=2026-12-10&to=2026-12-01", "?account=no-es-uuid"])(
    "valida los filtros (%s) antes de consultar",
    async (query) => {
      requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
      expect((await GET(url(query))).status).toBe(400);
      expect(loadBankDocumentsMock).not.toHaveBeenCalled();
    }
  );

  it("exporta un CSV con los documentos y pasa los filtros a la consulta", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "viewer", dealer_id: "dealer-1" } });
    loadBankDocumentsMock.mockResolvedValue({
      truncated: false,
      rows: [{
        id: "t1", date: "2026-12-08", kind: "check", bankAccountId: "b1", bankAccountName: "Banco Popular", number: "1001",
        reference: null, beneficiary: "Proveedor", beneficiaryBank: null, beneficiaryAccount: null, conceptId: null,
        conceptName: "Mantenimiento", amount: 1500, currency: "DOP", note: null, voidReason: null, deliveredAt: null,
        originType: "manual", status: "issued"
      }]
    });
    const response = await GET(url("?kind=check&status=issued&from=2026-12-01&to=2026-12-31"));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const body = await response.text();
    expect(body).toContain("\"Cheque\"");
    expect(body).toContain("\"1001\"");
    expect(body).toContain("\"1500.00\"");
    expect(body).toContain("\"Emitido\"");
    expect(loadBankDocumentsMock).toHaveBeenCalledWith({}, "dealer-1", expect.objectContaining({ kind: "check", status: "issued", from: "2026-12-01", to: "2026-12-31" }));
  });

  it("no entrega un export parcial si el registro supera el máximo", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
    loadBankDocumentsMock.mockResolvedValue({ rows: [], truncated: true });
    expect((await GET(url())).status).toBe(413);
  });

  it("explica cómo acotar si la lectura completa supera el límite", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
    loadBankDocumentsMock.mockRejectedValue(Object.assign(new Error("database details"), {
      code: "BANK_DOCUMENTS_LIMIT_EXCEEDED"
    }));
    const response = await GET(url("?status=issued"));
    expect(response.status).toBe(413);
    expect(await response.text()).toContain("Acota por fecha, cuenta u otros filtros");
  });
});
