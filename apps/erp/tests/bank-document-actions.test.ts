import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withPermission: vi.fn((_module: string, fn: (formData: FormData, dealerId: string, userId: string) => unknown) =>
    (_prevState: unknown, formData: FormData) => fn(formData, "dealer-1", "user-1")
  ),
  createSupabaseServerClient: vi.fn(),
  createSupabaseAdminClient: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  adminRpc: vi.fn()
}));

vi.mock("@/lib/server-action", () => ({ withPermission: mocks.withPermission }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: mocks.createSupabaseAdminClient }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

import { createTransactionAction, deliverCheckAction } from "@/app/(dashboard)/finance/actions";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("cheques y transferencias", () => {
  let inserted: Record<string, unknown> | null = null;
  let insertError: { code?: string; message: string } | null = null;
  let accountCurrency = "DOP";
  let conceptRow: Record<string, unknown> | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    inserted = null;
    insertError = null;
    accountCurrency = "DOP";
    conceptRow = null;
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => {
        if (table === "bank_accounts") {
          return { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { currency: accountCurrency, is_active: true }, error: null }) }) }) }) };
        }
        if (table === "transaction_concepts") {
          return { select: () => ({ eq: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: conceptRow, error: null }) }) }) }) }) };
        }
        if (table === "transactions") {
          return {
            insert: (payload: Record<string, unknown>) => {
              inserted = payload;
              return { select: () => ({ single: async () => (insertError ? { data: null, error: insertError } : { data: { id: "tx-1" }, error: null }) }) };
            }
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }
    });
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
    mocks.createSupabaseAdminClient.mockReturnValue({ rpc: mocks.adminRpc });
  });

  it("registra un cheque como egreso de la cuenta con número y beneficiario", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", document_kind: "check", amount: "1500",
      document_number: " 1001 ", counterparty: "Proveedor", date: "2026-12-08"
    }));
    expect(result).toMatchObject({ success: "Movimiento registrado" });
    expect(inserted).toMatchObject({
      bank_account_id: "bank-1", cash_box_id: null, type: "expense", document_kind: "check",
      document_number: "1001", counterparty: "Proveedor", origin_type: "manual"
    });
    expect(inserted).not.toHaveProperty("beneficiary_bank");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance/documents");
  });

  it("registra una transferencia con banco y cuenta del beneficiario", async () => {
    await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", document_kind: "transfer", amount: "2000",
      counterparty: "Proveedor", beneficiary_bank: "Banco BHD", beneficiary_account: "0012345678"
    }));
    expect(inserted).toMatchObject({ document_kind: "transfer", beneficiary_bank: "Banco BHD", beneficiary_account: "0012345678", document_number: null });
  });

  it("en una cuenta en dólares exige la tasa y la guarda con el cheque", async () => {
    accountCurrency = "USD";
    const base = { source: "bank:bank-1", type: "expense", document_kind: "check", amount: "100", document_number: "2001", counterparty: "Proveedor" };
    expect(await createTransactionAction({}, form(base))).toEqual({
      error: "Indica la tasa DOP por USD: el asiento de un movimiento en dólares se convierte a pesos con ella."
    });
    expect(inserted).toBeNull();
    expect(await createTransactionAction({}, form({ ...base, exchange_rate: "60.5" }))).toMatchObject({ success: "Movimiento registrado" });
    expect(inserted).toMatchObject({ currency: "USD", exchange_rate: 60.5, document_kind: "check", document_number: "2001" });
  });

  it("exige número de cheque y beneficiario, y solo permite egresos en cuentas bancarias", async () => {
    const base = { source: "bank:bank-1", type: "expense", document_kind: "check", amount: "10", document_number: "1", counterparty: "X" };
    expect(await createTransactionAction({}, form({ ...base, document_number: "" }))).toEqual({ error: "Indica el número del cheque" });
    expect(await createTransactionAction({}, form({ ...base, counterparty: "" }))).toEqual({ error: "Indica el beneficiario" });
    expect(await createTransactionAction({}, form({ ...base, document_kind: "transfer", counterparty: "" }))).toEqual({ error: "Indica el beneficiario" });
    expect(await createTransactionAction({}, form({ ...base, type: "income" }))).toEqual({ error: "Un cheque o una transferencia debe registrarse como egreso" });
    expect(await createTransactionAction({}, form({ ...base, source: "cash:cash-1" }))).toEqual({ error: "Los cheques y las transferencias solo aplican a cuentas bancarias" });
    expect(inserted).toBeNull();
  });

  it("rechaza un número de cheque repetido en la misma cuenta", async () => {
    insertError = { code: "23505", message: "duplicate key value violates unique constraint" };
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", document_kind: "check", amount: "10", document_number: "1001", counterparty: "X"
    }));
    expect(result).toEqual({ error: "El cheque N.º 1001 ya existe en esta cuenta (un cheque anulado conserva su número)" });
  });

  it("un concepto sin cuenta usa la contrapartida del formulario y contabiliza en el mismo paso", async () => {
    conceptRow = { id: "concept-1", dealer_id: "dealer-1", name: "QA concepto", scope: "banco", direction: "salida", is_active: true, account_id: null };
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "100",
      conceptId: "concept-1", counterparty_account_id: "acc-5101", note: "QA concepto flujo"
    }));
    expect(result).toMatchObject({ success: "Movimiento registrado", posted: true });
    expect(inserted).toMatchObject({ concept_id: "concept-1", counterparty_account_id: "acc-5101" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "tx-1",
      p_counterparty_account_id: "acc-5101"
    });
  });

  it("marca un cheque como entregado con el RPC protegido y deja auditoría", async () => {
    mocks.adminRpc.mockResolvedValue({ data: "2026-12-08T12:00:00Z", error: null });
    const result = await deliverCheckAction({}, form({ transaction_id: "tx-1" }));
    expect(result).toEqual({ success: "Cheque marcado como entregado" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("deliver_bank_check", { p_dealer_id: "dealer-1", p_actor_id: "user-1", p_transaction_id: "tx-1" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "transaction", entityId: "tx-1", dealerId: "dealer-1" }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance/documents");
  });

  it("devuelve el error del RPC al entregar y exige el cheque", async () => {
    expect(await deliverCheckAction({}, form({}))).toEqual({ error: "Cheque requerido" });
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "El cheque ya fue entregado" } });
    const result = await deliverCheckAction({}, form({ transaction_id: "tx-1" }));
    expect(result).toHaveProperty("error");
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
});
