import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  role: "finance" as string,
  userId: "user-1",
  dealerId: "dealer-1",
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn()
}));

vi.mock("@autiva/auth", () => ({
  requireActiveDealer: async () => ({
    profile: { id: mocks.userId, dealer_id: mocks.dealerId, role: mocks.role }
  }),
  logAudit: mocks.logAudit
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ rpc: mocks.adminRpc })
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, fn: (formData: FormData, dealerId: string, userId: string) => unknown) =>
    (_prevState: unknown, formData: FormData) => fn(formData, mocks.dealerId, mocks.userId)
}));

import {
  batchApprovePaymentRequestsAction,
  createPaymentRequestAction,
  decidePaymentRequestAction,
  executePaymentRequestAction,
  updatePaymentApprovalPolicyAction
} from "@/app/(dashboard)/finance/payment-requests/actions";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("payment request actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.role = "finance";
    mocks.adminRpc.mockResolvedValue({ data: UUID_1, error: null });
  });

  it("valida campos al crear solicitudes de pago", async () => {
    expect(await createPaymentRequestAction({}, form({
      request_type: "cash_expense",
      bank_account_id: UUID_1,
      amount: "0",
      beneficiary_name: "Suplidor",
      description: "Servicio"
    }))).toEqual({ error: "El monto debe ser mayor que cero" });

    expect(await createPaymentRequestAction({}, form({
      request_type: "payable",
      bank_account_id: UUID_1,
      amount: "100",
      description: "Pago CxP"
    }))).toEqual({ error: "Selecciona una cuenta por pagar válida" });

    expect(await createPaymentRequestAction({}, form({
      request_type: "advance",
      bank_account_id: UUID_1,
      amount: "100",
      beneficiary_name: "Suplidor",
      description: "Anticipo"
    }))).toEqual({ error: "Selecciona un proveedor válido para el anticipo" });
  });

  it("crea solicitud de egreso manual correctamente", async () => {
    const result = await createPaymentRequestAction({}, form({
      request_type: "cash_expense",
      bank_account_id: UUID_1,
      amount: "350",
      beneficiary_name: "Taller Eléctrico",
      description: "Reparación eléctrica",
      preferred_method: "check",
      concept_id: UUID_2
    }));

    expect(result).toEqual({ success: "Solicitud de pago registrada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("create_payment_request", expect.objectContaining({
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_request_type: "cash_expense",
      p_bank_account_id: UUID_1,
      p_amount: 350,
      p_preferred_method: "check",
      p_concept_id: UUID_2
    }));
  });

  it("bloquea aprobación/rechazo y política para rol finance y los permite a manager/owner", async () => {
    mocks.role = "finance";
    expect(await decidePaymentRequestAction({}, form({
      request_id: UUID_1,
      decision: "approved"
    }))).toEqual({ error: "Solo propietario, administrador o gerente pueden aprobar o rechazar solicitudes" });

    const batchFd = new FormData();
    batchFd.append("request_ids", UUID_1);
    expect(await batchApprovePaymentRequestsAction({}, batchFd)).toEqual({
      error: "Solo propietario, administrador o gerente pueden aprobar solicitudes masivamente"
    });

    expect(await updatePaymentApprovalPolicyAction({}, form({
      require_for_manual_bank_expenses: "on",
      min_amount_threshold: "100"
    }))).toEqual({ error: "Solo propietario o administrador pueden configurar la política de aprobación" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();

    mocks.role = "manager";
    expect(await decidePaymentRequestAction({}, form({
      request_id: UUID_1,
      decision: "approved"
    }))).toEqual({ success: "Solicitud aprobada" });

    mocks.adminRpc.mockResolvedValueOnce({ data: 2, error: null });
    batchFd.append("request_ids", UUID_2);
    expect(await batchApprovePaymentRequestsAction({}, batchFd)).toEqual({ success: "2 solicitudes aprobadas" });

    mocks.role = "owner";
    expect(await updatePaymentApprovalPolicyAction({}, form({
      require_for_manual_bank_expenses: "on",
      min_amount_threshold: "250"
    }))).toEqual({ success: "Política de solicitudes de pago actualizada" });
  });

  it("exige número de cheque y ejecuta pago aprobado", async () => {
    expect(await executePaymentRequestAction({}, form({
      request_id: UUID_1,
      method: "check"
    }))).toEqual({ error: "Indica el número de cheque en la referencia" });

    const result = await executePaymentRequestAction({}, form({
      request_id: UUID_1,
      method: "check",
      payment_date: "2026-12-08",
      bank_account_id: UUID_3,
      reference: "CHQ-401"
    }));
    expect(result).toEqual({ success: "Cheque emitido desde la solicitud" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("execute_payment_request", {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_request_id: UUID_1,
      p_method: "check",
      p_payment_date: "2026-12-08",
      p_bank_account_id: UUID_3,
      p_reference: "CHQ-401",
      p_exchange_rate: null
    });
  });

  it("explica que el número de cheque ya existe en la cuenta", async () => {
    mocks.adminRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'duplicate key value violates unique constraint "transactions_bank_check_number_unique"' }
    });

    expect(await executePaymentRequestAction({}, form({
      request_id: UUID_1,
      method: "check",
      reference: "CHQ-401"
    }))).toEqual({ error: "El cheque N.º CHQ-401 ya existe en esta cuenta (un cheque anulado conserva su número)" });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
