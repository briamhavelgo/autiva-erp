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

import { createTransactionAction } from "@/app/(dashboard)/finance/actions";
import { createBankChargeCreditFromLineAction } from "@/app/(dashboard)/accounting/bank-reconciliation/actions";

function form(entries: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("bank charge and credit actions", () => {
  let insertedTransaction: Record<string, unknown> | null = null;
  let selectedConcept: {
    id: string;
    dealer_id: string;
    name: string;
    scope: string;
    direction: string;
    is_active: boolean;
    account_id: string | null;
  } | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    insertedTransaction = null;
    selectedConcept = {
      id: "concept-1",
      dealer_id: "dealer-1",
      name: "Comisión bancaria",
      scope: "banco",
      direction: "salida",
      is_active: true,
      account_id: "acc-expense-1"
    };

    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => {
        if (table === "bank_accounts") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: { currency: "DOP", is_active: true }, error: null })
                })
              })
            })
          };
        }
        if (table === "cash_boxes") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { currency: "DOP", is_active: true, open_at: "2026-12-01T08:00:00Z", closed_at: null },
                    error: null
                  })
                })
              })
            })
          };
        }
        if (table === "transaction_concepts") {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  eq: () => ({
                    maybeSingle: async () => ({ data: selectedConcept, error: null })
                  })
                })
              })
            })
          };
        }
        if (table === "transactions") {
          return {
            insert: (payload: Record<string, unknown>) => {
              insertedTransaction = payload;
              return {
                select: () => ({
                  single: async () => ({ data: { id: "tx-bank-1" }, error: null })
                })
              };
            }
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }
    });

    mocks.adminRpc.mockResolvedValue({ data: { transaction_id: "tx-line-1", posted: true, document_kind: "bank_charge", type: "expense" }, error: null });
    mocks.createSupabaseAdminClient.mockReturnValue({ rpc: mocks.adminRpc });
  });

  it("registra un cargo bancario con NCF opcional y contabiliza con la cuenta del concepto", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1",
      document_kind: "bank_charge",
      type: "expense",
      amount: "450",
      ncf: "b0100000012",
      conceptId: "concept-1",
      counterparty: "Banco Popular"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "tx-bank-1", posted: true });
    expect(insertedTransaction).toMatchObject({
      bank_account_id: "bank-1",
      document_kind: "bank_charge",
      type: "expense",
      ncf: "B0100000012",
      concept_id: "concept-1"
    });
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "tx-bank-1",
      p_counterparty_account_id: "acc-expense-1"
    });
  });

  it("rechaza cargo bancario en caja o con tipo income o NCF inválido", async () => {
    expect(await createTransactionAction({}, form({
      source: "cash:cash-1",
      document_kind: "bank_charge",
      type: "expense",
      amount: "100"
    }))).toEqual({ error: "Los cargos y créditos bancarios solo aplican a cuentas bancarias" });

    expect(await createTransactionAction({}, form({
      source: "bank:bank-1",
      document_kind: "bank_charge",
      type: "income",
      amount: "100"
    }))).toEqual({ error: "Un cargo bancario debe registrarse como egreso" });

    expect(await createTransactionAction({}, form({
      source: "bank:bank-1",
      document_kind: "bank_credit",
      type: "expense",
      amount: "100"
    }))).toEqual({ error: "Un crédito bancario debe registrarse como ingreso" });

    expect(await createTransactionAction({}, form({
      source: "bank:bank-1",
      document_kind: "bank_charge",
      type: "expense",
      amount: "100",
      ncf: "123"
    }))).toEqual({ error: "El NCF debe tener entre 8 y 30 caracteres" });
  });

  it("crea cargo o crédito bancario desde una línea del extracto bancario", async () => {
    const lineId = "11111111-1111-4111-8111-111111111111";
    const result = await createBankChargeCreditFromLineAction({}, form({
      line_id: lineId,
      concept_id: "concept-1",
      ncf: "B0100000099",
      counterparty: "Banco Reservas",
      note: "Comisión transferencia"
    }));

    expect(mocks.adminRpc).toHaveBeenCalledWith("create_bank_charge_credit_from_line", {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_line_id: lineId,
      p_concept_id: "concept-1",
      p_counterparty: "Banco Reservas",
      p_ncf: "B0100000099",
      p_note: "Comisión transferencia"
    });
    expect(result).toEqual({ success: "Cargo bancario registrado, conciliado y contabilizado" });
  });

  describe("cuando el cargo no se contabiliza", () => {
    const lineId = "11111111-1111-4111-8111-111111111111";
    const unposted = { transaction_id: "tx-line-2", posted: false, document_kind: "bank_charge", type: "expense" };
    const adminWithConcept = (name: string | null) => {
      const maybeSingle = vi.fn().mockResolvedValue({ data: name ? { name } : null, error: null });
      const eqDealer = vi.fn().mockReturnValue({ maybeSingle });
      const eqId = vi.fn().mockReturnValue({ eq: eqDealer });
      const select = vi.fn().mockReturnValue({ eq: eqId });
      const from = vi.fn().mockReturnValue({ select });
      mocks.createSupabaseAdminClient.mockReturnValue({ rpc: mocks.adminRpc, from });
      return { from, eqId, eqDealer };
    };

    it("nombra el concepto sin cuenta contable y dice cómo resolverlo", async () => {
      mocks.adminRpc.mockResolvedValue({ data: unposted, error: null });
      const { from, eqId, eqDealer } = adminWithConcept("Comisión sin cuenta");

      const result = await createBankChargeCreditFromLineAction({}, form({ line_id: lineId, concept_id: "concept-9" }));

      expect(from).toHaveBeenCalledWith("transaction_concepts");
      expect(eqId).toHaveBeenCalledWith("id", "concept-9");
      expect(eqDealer).toHaveBeenCalledWith("dealer_id", "dealer-1");
      expect(result).toEqual({
        success: "Cargo bancario registrado y conciliado, pero sin asiento: el concepto «Comisión sin cuenta» aún no tiene cuenta contable asignada. Asígnale la cuenta en Contabilidad › Conceptos y usa «Contabilizar» en el movimiento desde Finanzas. No es necesario volver a registrarlo."
      });
    });

    it("explica que falta elegir un concepto cuando no se eligió ninguno", async () => {
      mocks.adminRpc.mockResolvedValue({ data: { ...unposted, document_kind: "bank_credit", type: "income" }, error: null });
      const { from } = adminWithConcept(null);

      const result = await createBankChargeCreditFromLineAction({}, form({ line_id: lineId, concept_id: "__none" }));

      expect(from).not.toHaveBeenCalled();
      expect(result).toEqual({
        success: "Crédito bancario registrado y conciliado, pero sin asiento: no elegiste un concepto. Usa «Contabilizar» en el movimiento desde Finanzas y elige la cuenta contable. No es necesario volver a registrarlo."
      });
    });

    it("no inventa el nombre si el concepto ya no se puede leer", async () => {
      mocks.adminRpc.mockResolvedValue({ data: unposted, error: null });
      adminWithConcept(null);

      const result = await createBankChargeCreditFromLineAction({}, form({ line_id: lineId, concept_id: "concept-9" }));

      expect(result).toEqual({ success: expect.stringContaining("sin asiento: el concepto elegido aún no tiene cuenta contable asignada.") });
    });
  });

  it("rechaza línea inválida en createBankChargeCreditFromLineAction", async () => {
    const result = await createBankChargeCreditFromLineAction({}, form({ line_id: "not-a-uuid" }));
    expect(result).toEqual({ error: "Identificador de línea inválido" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
});
