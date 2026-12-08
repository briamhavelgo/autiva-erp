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
