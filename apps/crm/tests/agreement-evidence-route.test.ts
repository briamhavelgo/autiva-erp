import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getSessionMock, logAuditMock, fromMock, createSignedUrlMock, filters } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  logAuditMock: vi.fn(),
  fromMock: vi.fn(),
  createSignedUrlMock: vi.fn(),
  filters: [] as Array<[string, string]>
}));

vi.mock("@autiva/auth", () => ({ getSession: getSessionMock, logAudit: logAuditMock }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: fromMock, storage: { from: () => ({ createSignedUrl: createSignedUrlMock }) } })
}));

import { GET } from "../src/app/(app)/agreements/evidence/[id]/route";

const dealerId = "dealer-123";
const evidenceId = "12345678-1234-4234-8234-123456789012";
const agreementId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SIGNED = "https://storage.example.test/signed/evidence.pdf?token=abc";

function session(overrides: Record<string, unknown> = {}) {
  return {
    profile: { is_active: true, role: "sales", ...(overrides.profile as object | undefined) },
    dealer: { id: dealerId, status: "active", plan: "pro", ...(overrides.dealer as object | undefined) }
  };
}

function request() {
  return new NextRequest(`https://crm.example.test/agreements/evidence/${evidenceId}`);
}

function call(id = evidenceId) {
  return GET(request(), { params: Promise.resolve({ id }) });
}

describe("GET evidencia de un acuerdo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    filters.length = 0;
    getSessionMock.mockResolvedValue(session());
    createSignedUrlMock.mockResolvedValue({ data: { signedUrl: SIGNED }, error: null });
    fromMock.mockImplementation(() => {
      const query: { eq: (column: string, value: string) => typeof query; maybeSingle: () => Promise<unknown> } = {
        eq(column, value) {
          filters.push([column, value]);
          return query;
        },
        async maybeSingle() {
          // Una evidencia de otro dealer no aparece: la consulta siempre se acota con dealer_id.
          const ownDealer = filters.some(([column, value]) => column === "dealer_id" && value === dealerId);
          return { data: ownDealer ? { id: evidenceId, agreement_id: agreementId, file_path: `${dealerId}/${agreementId}/recibo.pdf` } : null, error: null };
        }
      };
      return { select: () => query };
    });
  });

  it("entrega un enlace firmado de 60 s a un usuario autorizado y deja la auditoría", async () => {
    const response = await call();

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(SIGNED);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(createSignedUrlMock).toHaveBeenCalledWith(`${dealerId}/${agreementId}/recibo.pdf`, 60);
    expect(filters).toContainEqual(["dealer_id", dealerId]);
    expect(logAuditMock).toHaveBeenCalledWith(expect.objectContaining({
      action: "custom", entity: "sale_agreement_evidence", entityId: evidenceId, dealerId,
      meta: { event: "download", agreement_id: agreementId }
    }));
  });

  it("sin sesión redirige al login y no firma nada", async () => {
    getSessionMock.mockResolvedValue(null);
    const response = await call();

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://crm.example.test/login");
    expect(createSignedUrlMock).not.toHaveBeenCalled();
  });

  it.each([
    ["usuario inactivo", { profile: { is_active: false } }],
    ["concesionario suspendido", { dealer: { status: "suspended" } }],
    ["plan sin acceso al CRM", { dealer: { plan: "starter" } }],
    ["rol sin acceso al CRM", { profile: { role: "viewer" } }]
  ])("%s recibe 403 y no se firma el archivo", async (_name, overrides) => {
    getSessionMock.mockResolvedValue(session(overrides));
    const response = await call();

    expect(response.status).toBe(403);
    expect(createSignedUrlMock).not.toHaveBeenCalled();
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("rechaza un identificador que no es un UUID sin consultar la base", async () => {
    const response = await call("no-es-uuid");

    expect(response.status).toBe(404);
    expect(fromMock).not.toHaveBeenCalled();
  });

  it("una evidencia de otro concesionario responde 404 y queda auditada como descarga denegada", async () => {
    getSessionMock.mockResolvedValue(session({ dealer: { id: "otro-dealer" } }));
    const response = await call();

    expect(response.status).toBe(404);
    expect(createSignedUrlMock).not.toHaveBeenCalled();
    expect(logAuditMock).toHaveBeenCalledWith(expect.objectContaining({
      entityId: evidenceId, dealerId: "otro-dealer", meta: { event: "download_denied" }
    }));
  });

  it("si el almacenamiento no firma el archivo responde 500 sin auditar una descarga", async () => {
    createSignedUrlMock.mockResolvedValue({ data: null, error: { message: "boom" } });
    const response = await call();

    expect(response.status).toBe(500);
    expect(logAuditMock).not.toHaveBeenCalled();
  });
});
