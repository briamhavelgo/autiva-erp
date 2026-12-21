import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  from: vi.fn(),
  createSignedUrl: vi.fn(),
  logAudit: vi.fn(),
  logDenied: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ getSession: mocks.getSession, logAudit: mocks.logAudit }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({
    from: mocks.from,
    storage: { from: () => ({ createSignedUrl: mocks.createSignedUrl }) }
  })
}));
vi.mock("@/lib/document-download-audit", () => ({ logDeniedDocumentDownload: mocks.logDenied }));

import { GET } from "@/app/api/documents/[id]/route";

const dealerId = "d9444444-4444-4444-8444-444444444441";

function session(role: string) {
  return {
    user: { id: "d9444444-4444-4444-8444-444444444499" },
    dealer: { id: dealerId, status: "active" },
    profile: { dealer_id: dealerId, role, is_active: true }
  };
}

function documentResult(document: { id: string; file_path: string | null; sale_order_id: string | null; sale_document_code?: string | null; version?: number } | null) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: document, error: null })
  };
  mocks.from.mockReturnValue(query);
}

function request() {
  return new NextRequest("http://localhost/api/documents/document-1");
}

describe("document download permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: "http://storage.local/signed" }, error: null });
  });

  it("permite a ventas descargar un documento vinculado a una orden", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult({ id: "document-1", file_path: `${dealerId}/orders/doc.pdf`, sale_order_id: "order-1" });

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://storage.local/signed");
  });

  it("audita la descarga de una versión con orden, tipo y versión, sin nombre de archivo", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult({ id: "document-1", file_path: `${dealerId}/orders/doc.pdf`, sale_order_id: "order-1", sale_document_code: "contrato", version: 2 });

    await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entityId: "document-1",
      meta: { event: "download", order_id: "order-1", sale_document_code: "contrato", version: 2 }
    }));
  });

  it("niega a ventas un documento de oficina sin vínculo de venta", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult({ id: "document-1", file_path: `${dealerId}/documents/office.pdf`, sale_order_id: null });

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(403);
    expect(mocks.logDenied).toHaveBeenCalledWith(expect.objectContaining({ reason: "missing_permission" }));
  });

  it("mantiene el acceso de oficina para gerencia", async () => {
    mocks.getSession.mockResolvedValue(session("manager"));
    documentResult({ id: "document-1", file_path: `${dealerId}/documents/office.pdf`, sale_order_id: null });

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(307);
  });

  it("oculta la existencia de un documento de otro dealer", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult(null);

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(404);
    expect(mocks.logDenied).toHaveBeenCalledWith(expect.objectContaining({ reason: "not_found_or_out_of_scope" }));
  });

  it("rechaza documentos cuyo registro no tiene un archivo asociado", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult({ id: "document-1", file_path: null, sale_order_id: "order-1" });

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(404);
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
    expect(mocks.logDenied).toHaveBeenCalledWith(expect.objectContaining({ reason: "artifact_missing" }));
  });

  it("no registra una descarga cuando Storage no puede firmar el archivo", async () => {
    mocks.getSession.mockResolvedValue(session("sales"));
    documentResult({ id: "document-1", file_path: `${dealerId}/orders/doc.pdf`, sale_order_id: "order-1" });
    mocks.createSignedUrl.mockResolvedValue({ data: null, error: new Error("storage unavailable") });

    const response = await GET(request(), { params: Promise.resolve({ id: "document-1" }) });

    expect(response.status).toBe(500);
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
