import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ rpc: vi.fn() }),
  encryptPii: (value: string) => value
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.rpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) =>
      action(formData, "e6111111-1111-4111-8111-000000000001", "e6111111-1111-4111-8111-000000000901")
}));

import { voidSupplierTaxDocumentAction } from "@/app/(dashboard)/impuestos/606/actions";

const documentId = "e6111111-1111-4111-8111-000000000201";

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  formData.set("document_id", documentId);
  formData.set("reason", "Duplicado");
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("voidSupplierTaxDocumentAction", () => {
  beforeEach(() => {
    mocks.rpc.mockReset();
    mocks.logAudit.mockReset();
    mocks.revalidatePath.mockReset();
  });

  it("anula vía el RPC atómico, conserva actor y revalida sin duplicar auditoría", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });

    const result = await voidSupplierTaxDocumentAction({}, form());

    expect(mocks.rpc).toHaveBeenCalledWith("void_supplier_tax_document", {
      p_id: documentId,
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_actor_id: "e6111111-1111-4111-8111-000000000901",
      p_reason: "Duplicado"
    });
    expect(result).toEqual({ success: "Registro fiscal anulado; se conserva para auditoría" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/impuestos/606");
  });

  it("propaga el error de pagos activos y no audita", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "No se puede anular el documento porque tiene pagos activos." } });

    const result = await voidSupplierTaxDocumentAction({}, form());

    expect(result).toEqual({ error: "No se puede anular el documento porque tiene pagos activos." });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("conserva el mensaje del vínculo a costo y no revalida si el RPC rechaza", async () => {
    const message = "No se puede anular la factura 606: VIN 1HGBH41JXMN109186 tiene vinculado el costo repair (componente component-1). Resuelve el vínculo antes de continuar.";
    mocks.rpc.mockResolvedValue({ data: null, error: { message } });

    const result = await voidSupplierTaxDocumentAction({}, form());

    expect(result).toEqual({ error: message });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
