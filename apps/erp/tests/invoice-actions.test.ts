import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  submitAnecf: vi.fn()
}));

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/ecf-annulment", () => ({ submitAnecfForUnsentInvoice: mocks.submitAnecf }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_permission: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => action(formData, "dealer-1", "user-1")
}));
vi.mock("@/lib/ecf-transmission", () => ({ refreshEcfStatus: vi.fn(), transmitEcfInvoice: vi.fn() }));
vi.mock("@/lib/ecf-adjustment-transmission", () => ({ refreshEcfAdjustmentStatus: vi.fn(), transmitEcfAdjustment: vi.fn() }));
vi.mock("@/lib/ecf-lifecycle", () => ({ buildAdjustmentIdempotencyKey: vi.fn(), validateEcfAdjustment: vi.fn() }));

import { cancelInvoiceAction } from "@/app/invoices/[id]/actions";

function setupInvoice(invoice: { id: string; ncf: string; status: string } | null) {
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: invoice, error: null })
  };
  mocks.serverFrom.mockReturnValue(query);
  return query;
}

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({
    invoice_id: "invoice-1",
    cancellation_type: "1",
    notes: "Error de emisión",
    ...overrides
  })) data.set(key, value);
  return data;
}

describe("cancelInvoiceAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
    mocks.submitAnecf.mockResolvedValue({ status: "accepted" });
  });

  it("rechaza factura fuera del dealer de la sesión sin mutar", async () => {
    const query = setupInvoice(null);
    await expect(cancelInvoiceAction({}, form())).resolves.toEqual({ error: "Factura no encontrada" });
    expect(query.eq).toHaveBeenCalledWith("dealer_id", "dealer-1");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("valida el motivo antes de consultar o anular la factura", async () => {
    await expect(cancelInvoiceAction({}, form({ cancellation_type: "11" }))).resolves.toEqual({
      error: "Selecciona el motivo de la anulacion"
    });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("anula un NCF tradicional mediante la transacción atómica y registra auditoría", async () => {
    setupInvoice({ id: "invoice-1", ncf: "B0100000001", status: "issued" });
    await expect(cancelInvoiceAction({}, form())).resolves.toMatchObject({ success: expect.stringContaining("608") });
    expect(mocks.adminRpc).toHaveBeenCalledWith("cancel_invoice_transaction", {
      p_dealer_id: "dealer-1",
      p_invoice_id: "invoice-1",
      p_actor: "user-1",
      p_cancellation_type: 1,
      p_notes: "Error de emisión"
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      entityId: "invoice-1",
      meta: expect.objectContaining({ method: "608", ncf: "B0100000001" })
    }));
  });

  it("exige confirmación de no envío de un e-CF antes de iniciar ANECF", async () => {
    setupInvoice({ id: "invoice-1", ncf: "E3100000001", status: "issued" });
    await expect(cancelInvoiceAction({}, form())).resolves.toMatchObject({
      error: expect.stringContaining("Confirma que el e-CF no se envio")
    });
    expect(mocks.submitAnecf).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("completa ANECF y cancela el e-CF con el estado transaccional", async () => {
    setupInvoice({ id: "invoice-1", ncf: "E3100000001", status: "issued" });
    await expect(cancelInvoiceAction({}, form({ ecf_not_sent_confirmed: "on" }))).resolves.toMatchObject({
      success: expect.stringContaining("anulado por ANECF")
    });
    expect(mocks.submitAnecf).toHaveBeenCalledWith({
      invoiceId: "invoice-1",
      dealerId: "dealer-1",
      actorId: "user-1",
      reason: "Error de emisión",
      recipientNotSentConfirmed: true
    });
    expect(mocks.adminRpc).toHaveBeenCalledWith("cancel_invoice_transaction", expect.objectContaining({
      p_dealer_id: "dealer-1",
      p_invoice_id: "invoice-1"
    }));
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      meta: expect.objectContaining({ method: "ANECF" })
    }));
  });

  it("no cambia el estado local si ANECF no fue aceptada", async () => {
    setupInvoice({ id: "invoice-1", ncf: "E3100000001", status: "issued" });
    mocks.submitAnecf.mockResolvedValue({ status: "rejected", error: "DGII rechazó la anulación" });
    await expect(cancelInvoiceAction({}, form({ ecf_not_sent_confirmed: "on" }))).resolves.toEqual({
      error: "DGII rechazó la anulación"
    });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza una factura ya anulada sin llamar al RPC", async () => {
    setupInvoice({ id: "invoice-1", ncf: "B0100000001", status: "cancelled" });
    await expect(cancelInvoiceAction({}, form())).resolves.toEqual({ error: "La factura ya esta anulada" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("propaga el error del RPC de anulación sin auditar ni revalidar", async () => {
    setupInvoice({ id: "invoice-1", ncf: "B0100000001", status: "issued" });
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "postgres: NCF fuera del rango autorizado" } });
    await expect(cancelInvoiceAction({}, form())).resolves.toEqual({ error: "NCF fuera del rango autorizado" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("rechaza sin invoice_id antes de consultar la factura", async () => {
    await expect(cancelInvoiceAction({}, form({ invoice_id: "" }))).resolves.toEqual({ error: "Factura no encontrada" });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
});
