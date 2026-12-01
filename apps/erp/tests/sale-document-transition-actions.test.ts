import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  adminRpc: vi.fn(),
  serverFrom: vi.fn(),
  orderStatus: "draft",
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom }),
  decryptPii: vi.fn(),
  encryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));

import { authorizeSaleDeliveryAction, confirmSaleOrderAction, emitInvoiceAction, grantSaleDocumentExceptionAction } from "@/app/(dashboard)/sales/actions";

function form() {
  const data = new FormData();
  data.set("order_id", "11111111-1111-4111-8111-111111111111");
  return data;
}

function orderQuery() {
  const query = {
    select: vi.fn(() => query),
    eq: vi.fn(() => query),
    maybeSingle: vi.fn(async () => ({ data: { status: mocks.orderStatus }, error: null }))
  };
  return query;
}

describe("sale order document transition validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({
      data: { allowed: false, message: "No hay una política documental activa para esta etapa.", missing_codes: [] },
      error: null
    });
  });

  it.each([
    { name: "confirmar", action: confirmSaleOrderAction, stage: "before_confirm" },
    { name: "facturar", action: emitInvoiceAction, stage: "before_invoice" },
    { name: "autorizar la entrega", action: authorizeSaleDeliveryAction, stage: "before_delivery" }
  ])("bloquea $name si la política documental no está activa", async ({ action, stage }) => {
    const result = await action({}, form());

    expect(result).toMatchObject({ error: expect.stringMatching(/política documental activa/i) });
    expect(mocks.adminRpc).toHaveBeenCalledWith("validate_sale_order_documents", {
      p_order_id: "11111111-1111-4111-8111-111111111111",
      p_dealer_id: "dealer-1",
      p_stage: stage
    });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});

describe("sale document exception action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.orderStatus = "draft";
    mocks.serverFrom.mockReturnValue(orderQuery());
    mocks.adminRpc.mockResolvedValue({ data: "exception-1", error: null });
  });

  it("requires a reason before calling the trusted RPC", async () => {
    const data = form();
    data.set("stage", "before_confirm");
    data.set("document_code", "conozca_cliente");
    data.set("reason", "  ");

    const result = await grantSaleDocumentExceptionAction({}, data);

    expect(result).toMatchObject({ error: expect.stringMatching(/motivo/i) });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rejects an exception for a stage other than the order's active stage", async () => {
    const data = form();
    data.set("stage", "before_invoice");
    data.set("document_code", "conozca_cliente");
    data.set("reason", "Aprobado por gerencia");

    const result = await grantSaleDocumentExceptionAction({}, data);

    expect(result).toMatchObject({ error: expect.stringMatching(/etapa documental activa/i) });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("uses the authenticated actor and persists the scoped exception through the RPC", async () => {
    const data = form();
    data.set("stage", "before_confirm");
    data.set("document_code", "conozca_cliente");
    data.set("reason", "Aprobado por gerencia");

    const result = await grantSaleDocumentExceptionAction({}, data);

    expect(result).toMatchObject({ success: expect.stringMatching(/excepci/i) });
    expect(mocks.adminRpc).toHaveBeenCalledWith("grant_sale_document_exception", {
      p_dealer_id: "dealer-1",
      p_actor_profile_id: "user-1",
      p_sale_order_id: "11111111-1111-4111-8111-111111111111",
      p_stage: "before_confirm",
      p_document_code: "conozca_cliente",
      p_reason: "Aprobado por gerencia"
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/sales/11111111-1111-4111-8111-111111111111");
  });
});
