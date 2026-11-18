import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  insertRow: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

type QueryResult = { data?: unknown; error?: { message: string } | null };
type Query = {
  select: () => Query;
  insert: (row?: unknown) => Query;
  eq: () => Query;
  maybeSingle: () => Promise<QueryResult>;
  single: () => Promise<QueryResult>;
};

function tableMock(resultFor: (operation: "select" | "insert") => QueryResult): Query {
  let operation: "select" | "insert" = "select";
  const query: Query = {
    select: () => query,
    insert: (row?: unknown) => { operation = "insert"; mocks.insertRow(row); return query; },
    eq: () => query,
    maybeSingle: async () => resultFor(operation),
    single: async () => resultFor(operation)
  };
  return query;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, storage: { from: () => ({ upload: mocks.upload, remove: mocks.remove }) } })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "d9444444-4444-4444-8444-444444444441", "d9444444-4444-4444-8444-444444444499")
}));

import { uploadSaleDocumentAction } from "@/app/(dashboard)/sales/[id]/documents-actions";

const orderId = "d9444444-4444-4444-8444-444444444451";

function pdfFile(name = "contrato.pdf", type = "application/pdf") {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], name, { type });
}

function form(overrides: Record<string, string | File> = {}) {
  const formData = new FormData();
  formData.set("order_id", orderId);
  formData.set("sale_document_code", "conozca_cliente");
  formData.set("file", pdfFile());
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("uploadSaleDocumentAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.serverFrom.mockImplementation((table: string) => tableMock(() =>
      table === "sale_orders" ? { data: { id: orderId }, error: null } : { data: null, error: null }
    ));
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "insert" ? { data: { id: "document-1", version: 1 }, error: null } : { data: null, error: null }
    ));
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
  });

  it("rechaza un tipo de archivo no permitido sin subirlo", async () => {
    const result = await uploadSaleDocumentAction({}, form({ file: pdfFile("script.html", "text/html") }));
    expect(result).toMatchObject({ error: expect.stringMatching(/no permitido/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rechaza un código documental no registrado sin subirlo", async () => {
    const result = await uploadSaleDocumentAction({}, form({ sale_document_code: "admin_override" }));
    expect(result).toMatchObject({ error: expect.stringMatching(/documento/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rechaza una orden de otro dealer", async () => {
    mocks.serverFrom.mockImplementation((table: string) => tableMock(() =>
      table === "sale_orders" ? { data: null, error: null } : { data: { id: "document-1" }, error: null }
    ));
    const result = await uploadSaleDocumentAction({}, form());
    expect(result).toEqual({ error: "Orden no encontrada" });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("sube el archivo y lo vincula a la orden con auditoría", async () => {
    const result = await uploadSaleDocumentAction({}, form({ title: "Contrato firmado" }));
    expect(result).toEqual({ success: "Documento agregado" });
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.stringContaining(`d9444444-4444-4444-8444-444444444441/orders/${orderId}/`),
      expect.any(File),
      expect.objectContaining({ contentType: "application/pdf" })
    );
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "create",
      entity: "sale_document",
      entityId: "document-1",
      meta: { order_id: orderId, sale_document_code: "conozca_cliente", version: 1 }
    }));
    expect(mocks.adminFrom).toHaveBeenCalledWith("documents");
    expect(mocks.insertRow).toHaveBeenCalledWith(expect.objectContaining({ sale_document_code: "conozca_cliente" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith(`/sales/${orderId}`);
  });

  it("avisa que la subida es una versión nueva cuando ya había un documento de ese tipo", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "insert" ? { data: { id: "document-2", version: 2 }, error: null } : { data: null, error: null }
    ));
    const result = await uploadSaleDocumentAction({}, form());
    expect(result).toEqual({ success: expect.stringMatching(/versión 2.*histórico/i) });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ meta: expect.objectContaining({ version: 2 }) }));
  });

  it("elimina el archivo subido si falla el registro en la base", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "insert" ? { data: null, error: { message: "insert failed" } } : { data: null, error: null }
    ));
    const result = await uploadSaleDocumentAction({}, form());
    expect(result).toEqual({ error: "insert failed" });
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    expect(mocks.remove).toHaveBeenCalledTimes(1);
  });
});
