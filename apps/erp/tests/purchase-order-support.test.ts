import { beforeEach, describe, expect, it, vi } from "vitest";

const dealerId = "d9444444-4444-4444-8444-444444444441";
const userId = "d9444444-4444-4444-8444-444444444499";
const orderId = "d9444444-4444-4444-8444-444444444451";
const documentId = "d9444444-4444-4444-8444-444444444461";
const objectPath = `${dealerId}/purchases/${orderId}/${documentId}.pdf`;

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  storageFrom: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  createSignedUrl: vi.fn(),
  insertRow: vi.fn(),
  updateRow: vi.fn(),
  filters: [] as Array<{ table: string; column: string; value: string }>,
  orderResult: { data: null as unknown, error: null as { message: string; code?: string } | null },
  supportResult: { data: null as unknown, error: null as { message: string; code?: string } | null },
  insertResult: { data: null as unknown, error: null as { message: string; code?: string } | null },
  updateResult: { data: null as unknown, error: null as { message: string; code?: string } | null },
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

type QueryResult = { data?: unknown; error?: { message: string; code?: string } | null };
type Query = {
  select: (columns?: string) => Query;
  insert: (row: unknown) => Query;
  update: (row: unknown) => Query;
  eq: (column: string, value: string) => Query;
  maybeSingle: () => Promise<QueryResult>;
  single: () => Promise<QueryResult>;
};

function tableMock(source: "server" | "admin", table: string): Query {
  let operation: "select" | "insert" | "update" = "select";
  const query: Query = {
    select: () => query,
    insert: (row) => { operation = "insert"; mocks.insertRow(row); return query; },
    update: (row) => { operation = "update"; mocks.updateRow(row); return query; },
    eq: (column, value) => { mocks.filters.push({ table, column, value }); return query; },
    maybeSingle: async () => resultFor(source, operation),
    single: async () => resultFor(source, operation)
  };
  return query;
}

function resultFor(source: "server" | "admin", operation: "select" | "insert" | "update"): QueryResult {
  if (source === "server") return mocks.orderResult;
  if (operation === "insert") return mocks.insertResult;
  if (operation === "update") return mocks.updateResult;
  return mocks.supportResult;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, storage: { from: mocks.storageFrom } })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealer: string, user: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, dealerId, userId)
}));

import {
  createPurchaseOrderSupportDownloadUrlAction,
  uploadPurchaseOrderSupportAction,
  voidPurchaseOrderSupportAction
} from "@/app/(dashboard)/purchases/actions";

function pdfFile() {
  return new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], "agreement.pdf", { type: "application/pdf" });
}

function form(overrides: Record<string, string | File> = {}) {
  const formData = new FormData();
  formData.set("purchase_order_id", orderId);
  formData.set("support_type", "purchase_agreement");
  formData.set("reference", "Contrato de compra");
  formData.set("file", pdfFile());
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("purchase order support actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.filters.length = 0;
    mocks.orderResult = { data: { id: orderId, po_no: "PO-00001" }, error: null };
    mocks.supportResult = { data: { id: documentId, status: "active", source_file_path: objectPath }, error: null };
    mocks.insertResult = { data: { id: documentId }, error: null };
    mocks.updateResult = { data: { id: documentId }, error: null };
    mocks.serverFrom.mockImplementation((table: string) => tableMock("server", table));
    mocks.adminFrom.mockImplementation((table: string) => tableMock("admin", table));
    mocks.storageFrom.mockReturnValue({
      upload: mocks.upload,
      remove: mocks.remove,
      createSignedUrl: mocks.createSignedUrl
    });
    mocks.upload.mockResolvedValue({ error: null });
    mocks.remove.mockResolvedValue({ error: null });
    mocks.createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://storage.test/signed" }, error: null });
    mocks.logAudit.mockResolvedValue(undefined);
  });

  it("validates the order before uploading and stores tenant-scoped metadata", async () => {
    const result = await uploadPurchaseOrderSupportAction({}, form());

    expect(result).toEqual({ success: "Soporte agregado a la orden" });
    expect(mocks.serverFrom).toHaveBeenCalledWith("purchase_orders");
    expect(mocks.upload).toHaveBeenCalledWith(
      expect.stringMatching(new RegExp(`^${dealerId}/purchases/${orderId}/[\\da-f-]+\\.pdf$`)),
      expect.any(File),
      { contentType: "application/pdf", upsert: false }
    );
    expect(mocks.adminFrom).toHaveBeenCalledWith("purchase_order_support_documents");
    expect(mocks.insertRow).toHaveBeenCalledWith(expect.objectContaining({
      dealer_id: dealerId,
      purchase_order_id: orderId,
      support_type: "purchase_agreement",
      reference: "Contrato de compra",
      source_file_path: expect.stringContaining(`${dealerId}/purchases/${orderId}/`),
      source_mime: "application/pdf",
      created_by: userId
    }));
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "purchase_order_support_document" }));
  });

  it("rejects a purchase order from another dealer before upload", async () => {
    mocks.orderResult = { data: null, error: null };
    const result = await uploadPurchaseOrderSupportAction({}, form());

    expect(result).toEqual({ error: "La orden de compra no pertenece a este concesionario" });
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("rejects a file whose extension and MIME do not match", async () => {
    const result = await uploadPurchaseOrderSupportAction({}, form({
      file: new File([new Uint8Array([0xff, 0xd8, 0xff])], "agreement.pdf", { type: "image/jpeg" })
    }));

    expect(result).toMatchObject({ error: expect.stringMatching(/formato/i) });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("reports a storage upload failure without inserting a document row", async () => {
    mocks.upload.mockResolvedValue({ error: { message: "storage unavailable" } });
    const result = await uploadPurchaseOrderSupportAction({}, form());

    expect(result).toMatchObject({ error: expect.stringMatching(/storage unavailable/) });
    expect(mocks.insertRow).not.toHaveBeenCalled();
  });

  it("removes the uploaded object when the metadata insert fails", async () => {
    mocks.insertResult = { data: null, error: { message: "insert failed" } };
    const result = await uploadPurchaseOrderSupportAction({}, form());

    expect(result).toEqual({ error: "insert failed" });
    expect(mocks.remove).toHaveBeenCalledWith([expect.stringContaining(`${dealerId}/purchases/${orderId}/`)]);
  });

  it("reports when cleanup fails instead of hiding the orphaned object", async () => {
    mocks.insertResult = { data: null, error: { message: "insert failed" } };
    mocks.remove.mockResolvedValue({ error: { message: "cleanup failed" } });
    const result = await uploadPurchaseOrderSupportAction({}, form());

    expect(result).toMatchObject({ error: expect.stringMatching(/no se pudo limpiar/i) });
  });

  it("requires a reason before voiding support", async () => {
    const result = await voidPurchaseOrderSupportAction({}, form({ support_document_id: documentId, reason: "   " }));

    expect(result).toMatchObject({ error: expect.stringMatching(/motivo/i) });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("voids atomically with actor and reason while retaining the stored file", async () => {
    const result = await voidPurchaseOrderSupportAction({}, form({
      support_document_id: documentId,
      reason: "Documento duplicado"
    }));

    expect(result).toEqual({ success: "Soporte anulado; el archivo se conserva" });
    expect(mocks.updateRow).toHaveBeenCalledWith(expect.objectContaining({
      status: "voided",
      void_reason: "Documento duplicado",
      voided_by: userId,
      voided_at: expect.any(String)
    }));
    expect(mocks.filters).toEqual(expect.arrayContaining([
      { table: "purchase_order_support_documents", column: "id", value: documentId },
      { table: "purchase_order_support_documents", column: "dealer_id", value: dealerId },
      { table: "purchase_order_support_documents", column: "status", value: "active" }
    ]));
    expect(mocks.remove).not.toHaveBeenCalled();
  });

  it("rejects a document already voided by a concurrent request", async () => {
    mocks.updateResult = { data: null, error: null };
    const result = await voidPurchaseOrderSupportAction({}, form({
      support_document_id: documentId,
      reason: "Documento duplicado"
    }));

    expect(result).toMatchObject({ error: expect.stringMatching(/ya fue anulado|cambió/i) });
  });

  it("creates a short-lived signed download URL only for the current dealer's document", async () => {
    const formData = form({ support_document_id: documentId });
    const result = await createPurchaseOrderSupportDownloadUrlAction({}, formData);

    expect(result).toEqual({ signedUrl: "https://storage.test/signed" });
    expect(mocks.filters).toEqual(expect.arrayContaining([
      { table: "purchase_order_support_documents", column: "id", value: documentId },
      { table: "purchase_order_support_documents", column: "dealer_id", value: dealerId }
    ]));
    expect(mocks.createSignedUrl).toHaveBeenCalledWith(objectPath, 60, { download: true });
  });

  it("refuses to sign a storage path outside the current dealer's purchase folder", async () => {
    mocks.supportResult = {
      data: { id: documentId, status: "active", source_file_path: "another-dealer/purchases/file.pdf" },
      error: null
    };
    const result = await createPurchaseOrderSupportDownloadUrlAction({}, form({ support_document_id: documentId }));

    expect(result).toEqual({ error: "La ruta del soporte no pertenece a este concesionario" });
    expect(mocks.createSignedUrl).not.toHaveBeenCalled();
  });
});
