import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  contractPost: vi.fn(),
  documentPost: vi.fn()
}));

vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));
vi.mock("@/app/api/contracts/[orderId]/pdf/route", () => ({ POST: mocks.contractPost }));
vi.mock("@/app/api/sales/[orderId]/documents/[code]/pdf/route", () => ({ POST: mocks.documentPost }));

import { emitSaleDocumentAction } from "@/app/(dashboard)/sales/document-actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ order_id: "order-1", document_code: "contrato_venta_vehiculo", ...overrides })) {
    data.set(key, value);
  }
  return data;
}

describe("emitSaleDocumentAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.contractPost.mockResolvedValue(new Response(null, { status: 200 }));
    mocks.documentPost.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it("emite contrato a través del POST protegido con permiso de ventas", async () => {
    await expect(emitSaleDocumentAction({}, form())).resolves.toEqual({ success: "Documento emitido" });
    expect(mocks.contractPost).toHaveBeenCalledWith(expect.any(Request), expect.objectContaining({ params: expect.any(Promise) }));
    expect(mocks.documentPost).not.toHaveBeenCalled();
  });

  it("no acepta códigos arbitrarios", async () => {
    await expect(emitSaleDocumentAction({}, form({ document_code: "otro" }))).resolves.toMatchObject({ error: expect.any(String) });
    expect(mocks.contractPost).not.toHaveBeenCalled();
    expect(mocks.documentPost).not.toHaveBeenCalled();
  });

  it("muestra el error JSON legible del handler de emisión", async () => {
    mocks.contractPost.mockResolvedValue(Response.json({ error: "Falta el modelo aprobado." }, { status: 400 }));

    await expect(emitSaleDocumentAction({}, form())).resolves.toEqual({ error: "Falta el modelo aprobado." });
  });

  it("conserva el texto crudo si el handler no devuelve JSON", async () => {
    mocks.contractPost.mockResolvedValue(new Response("Error interno", { status: 500 }));

    await expect(emitSaleDocumentAction({}, form())).resolves.toEqual({ error: "Error interno" });
  });
});
