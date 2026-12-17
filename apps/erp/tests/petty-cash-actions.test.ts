import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withPermission: vi.fn((_module: string, fn: (formData: FormData, dealerId: string, userId: string) => unknown) =>
    (_prevState: unknown, formData: FormData) => fn(formData, "dealer-1", "user-1")
  ),
  createSupabaseAdminClient: vi.fn(),
  revalidatePath: vi.fn(),
  adminRpc: vi.fn()
}));

vi.mock("@/lib/server-action", () => ({ withPermission: mocks.withPermission }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createSupabaseAdminClient }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import {
  configurePettyCashBoxAction,
  createPettyCashDisbursementAction,
  decidePettyCashReplenishmentAction,
  formalizePettyCashDisbursementAction,
  payPettyCashReplenishmentAction
} from "@/app/(dashboard)/accounting/petty-cash/actions";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";
const UUID_4 = "44444444-4444-4444-8444-444444444444";
const UUID_5 = "55555555-5555-4555-8555-555555555555";

describe("petty cash accounting actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.adminRpc.mockResolvedValue({ data: UUID_1, error: null });
    mocks.createSupabaseAdminClient.mockReturnValue({ rpc: mocks.adminRpc });
  });

  it("configura caja chica con parámetros opcionales y obligatorios", async () => {
    const result = await configurePettyCashBoxAction({}, form({
      cash_box_id: UUID_1,
      custodian_profile_id: UUID_2,
      supervisor_profile_id: UUID_3,
      permanent_fund_amount: "10000",
      max_disbursement_amount: "2000",
      replenishment_threshold_amount: "3000"
    }));

    expect(result).toEqual({ success: "Caja chica configurada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("configure_petty_cash_box", {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_cash_box_id: UUID_1,
      p_custodian_profile_id: UUID_2,
      p_supervisor_profile_id: UUID_3,
      p_permanent_fund_amount: 10000,
      p_max_disbursement_amount: 2000,
      p_replenishment_threshold_amount: 3000,
      p_is_active: true
    });
  });

  it("valida parámetros de vale, formalización y aprobación", async () => {
    expect(await createPettyCashDisbursementAction({}, form({
      submission_id: UUID_4,
      petty_cash_box_id: UUID_1,
      amount: "0",
      beneficiary: "Juan",
      description: "Compra"
    }))).toEqual({ error: "El monto debe ser mayor que cero" });

    expect(await formalizePettyCashDisbursementAction({}, form({
      disbursement_id: UUID_1,
      kind: "minor_expense"
    }))).toEqual({ error: "Selecciona un concepto o cuenta contable de gasto" });

    expect(await formalizePettyCashDisbursementAction({}, form({
      disbursement_id: UUID_1,
      kind: "supplier_606"
    }))).toEqual({ error: "Selecciona la factura 606 por pagar" });

    expect(await decidePettyCashReplenishmentAction({}, form({
      replenishment_id: UUID_1,
      decision: "invalid"
    }))).toEqual({ error: "Decisión inválida" });
  });

  it("reenvía la misma clave de intención al RPC y mantiene claves distintas entre operaciones", async () => {
    const submittedForm = form({
      submission_id: UUID_4,
      petty_cash_box_id: UUID_1,
      amount: "125",
      disbursement_date: "2026-12-14",
      beneficiary: "Mismo beneficiario",
      description: "Mismo formulario"
    });

    await Promise.all([
      createPettyCashDisbursementAction({}, submittedForm),
      createPettyCashDisbursementAction({}, submittedForm)
    ]);

    const expectedArgs = {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_submission_id: UUID_4,
      p_petty_cash_box_id: UUID_1,
      p_amount: 125,
      p_disbursement_date: "2026-12-14",
      p_beneficiary: "Mismo beneficiario",
      p_description: "Mismo formulario"
    };
    expect(mocks.adminRpc).toHaveBeenNthCalledWith(1, "create_petty_cash_disbursement", expectedArgs);
    expect(mocks.adminRpc).toHaveBeenNthCalledWith(2, "create_petty_cash_disbursement", expectedArgs);

    const otherIntent = form({
      submission_id: UUID_5,
      petty_cash_box_id: UUID_1,
      amount: "125",
      disbursement_date: "2026-12-14",
      beneficiary: "Mismo beneficiario",
      description: "Mismo formulario"
    });
    await createPettyCashDisbursementAction({}, otherIntent);
    expect(mocks.adminRpc).toHaveBeenNthCalledWith(3, "create_petty_cash_disbursement", {
      ...expectedArgs,
      p_submission_id: UUID_5
    });
  });

  it("rechaza una clave de intención ausente o mal formada antes de llamar al RPC", async () => {
    const values = {
      petty_cash_box_id: UUID_1,
      amount: "125",
      disbursement_date: "2026-12-14",
      beneficiary: "Beneficiario",
      description: "Compra válida"
    };

    expect(await createPettyCashDisbursementAction({}, form({ ...values, submission_id: "not-a-uuid" })))
      .toEqual({ error: "La clave del intento no es válida" });
    expect(await createPettyCashDisbursementAction({}, form(values)))
      .toEqual({ error: "La clave del intento no es válida" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("advierte si el RPC devuelve un error de transporte sin confirmar si registró el vale", async () => {
    mocks.adminRpc.mockResolvedValueOnce({
      error: {
        message: "FetchError: network timeout",
        details: "internal stack trace",
        hint: "",
        code: "",
      },
      data: null,
      count: null,
      status: 0,
      statusText: "",
    });
    const submittedForm = form({
      submission_id: UUID_4,
      petty_cash_box_id: UUID_1,
      amount: "125",
      beneficiary: "Beneficiario",
      description: "Compra"
    });

    const result = await createPettyCashDisbursementAction({}, submittedForm);

    expect(result).toEqual({
      error: "No se pudo confirmar el vale. Revisa los vales antes de reenviar para evitar duplicados."
    });
    expect(mocks.adminRpc).toHaveBeenCalledWith("create_petty_cash_disbursement", expect.objectContaining({
      p_submission_id: UUID_4
    }));
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("mantiene el mensaje del rechazo PostgreSQL confirmado y no lo clasifica como transporte", async () => {
    mocks.adminRpc.mockResolvedValueOnce({
      error: {
        message: "Monto excede el límite permitido",
        details: "La validación del RPC rechazó el monto",
        hint: "",
        code: "P0001",
      },
      data: null,
      count: null,
      status: 400,
      statusText: "Bad Request",
    });

    const result = await createPettyCashDisbursementAction({}, form({
      submission_id: UUID_4,
      petty_cash_box_id: UUID_1,
      amount: "125",
      beneficiary: "Beneficiario",
      description: "Compra"
    }));

    expect(result).toEqual({ error: "Monto excede el límite permitido" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("paga reposición desde banco", async () => {
    const result = await payPettyCashReplenishmentAction({}, form({
      replenishment_id: UUID_1,
      bank_account_id: UUID_2,
      payment_reference: "TRF-001"
    }));

    expect(result).toEqual({ success: "Reposición pagada y contabilizada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("pay_petty_cash_replenishment", {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_replenishment_id: UUID_1,
      p_bank_account_id: UUID_2,
      p_payment_reference: "TRF-001"
    });
  });
});
