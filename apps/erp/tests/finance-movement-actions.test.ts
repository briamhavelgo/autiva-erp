import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(), adminFrom: vi.fn(), rpc: vi.fn(), adminRpc: vi.fn(), logAudit: vi.fn(), revalidatePath: vi.fn(), allowed: true
}));

type Result = { data?: any; error?: { message: string } | null };
function query(result: (table: string, op: string, filters: Record<string, unknown>, values?: unknown) => Result, table: string) {
  let op = "select";
  let values: unknown;
  const filters: Record<string, unknown> = {};
  const self: any = {
    select: () => self,
    insert: (v: unknown) => { op = "insert"; values = v; return self; },
     update: (v: unknown) => { op = "update"; values = v; return self; },
     eq: (k: string, v: unknown) => { filters[k] = v; return self; },
     is: (k: string, v: unknown) => { filters[k] = v; return self; },
     maybeSingle: async () => result(table, op, filters, values),
    single: async () => result(table, op, filters, values)
  };
  return self;
}

vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: mocks.serverFrom, rpc: mocks.rpc }) }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc }) }));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (previous: unknown, formData: FormData) => mocks.allowed
      ? action(formData, "dealer-1", "user-1")
      : Promise.resolve({ error: "Acceso denegado. No tienes permisos para este módulo." })
}));

import { createBankAccountAction, createTransactionAction, postTransactionAction, voidTransactionAction, voidTransferAction } from "@/app/(dashboard)/finance/actions";
import { compatibleTransactionConcepts, shouldPreselectConcept } from "@/app/(dashboard)/finance/transaction-concepts";

function form(values: Record<string, string>) {
  const result = new FormData();
  for (const [key, value] of Object.entries(values)) result.set(key, value);
  return result;
}

describe("finance movement accounting actions", () => {
  let insertedTransaction: Record<string, unknown> | undefined;
  let insertedBankAccount: Record<string, unknown> | undefined;
  let selectedConcept: Record<string, unknown> | null;

  beforeEach(() => {
    vi.clearAllMocks();
    insertedTransaction = undefined;
    insertedBankAccount = undefined;
    selectedConcept = {
      id: "concept-1", dealer_id: "dealer-1", name: "Gastos operativos",
      scope: "banco", direction: "salida", is_active: true, account_id: "account-from-concept"
    };
    mocks.allowed = true;
    mocks.serverFrom.mockImplementation((table: string) => query((_t, op, _filters, values) => {
      if (table === "transactions" && op === "insert") insertedTransaction = values as Record<string, unknown>;
      if (table === "bank_accounts" && op === "insert") insertedBankAccount = values as Record<string, unknown>;
      return table === "bank_accounts" && op === "select"
        ? { data: { currency: "DOP", is_active: true }, error: null }
        : table === "transaction_concepts" && op === "select"
          ? { data: selectedConcept, error: null }
        : { data: { id: "transaction-1" }, error: null };
    }, table));
    mocks.adminFrom.mockImplementation((table: string) => query((_t, op) =>
      op === "select"
        ? table === "transactions"
          ? { data: { id: "transaction-1", origin_type: "manual", record_status: "active" }, error: null }
          : { data: null, error: null }
        : { data: { id: "transaction-1" }, error: null }, table));
    mocks.adminRpc.mockResolvedValue({ data: "entry-1", error: null });
  });

  it("crea la cuenta con el saldo de apertura en centavos y como saldo actual", async () => {
    const result = await createBankAccountAction({}, form({ bank_name: "Banco Uno", opening_balance: "-123.45" }));
    expect(result).toEqual({ success: "Cuenta bancaria creada" });
    expect(insertedBankAccount).toMatchObject({ opening_balance_cents: -12345, balance: -123.45 });
  });

  it("usa saldo de apertura cero por defecto", async () => {
    const result = await createBankAccountAction({}, form({ bank_name: "Banco Uno" }));
    expect(result).toEqual({ success: "Cuenta bancaria creada" });
    expect(insertedBankAccount).toMatchObject({ opening_balance_cents: 0, balance: 0 });
  });

  it("rechaza un saldo de apertura inválido antes de escribir", async () => {
    const result = await createBankAccountAction({}, form({ bank_name: "Banco Uno", opening_balance: "1.234" }));
    expect(result).toEqual({ error: "El saldo inicial debe ser un importe válido con hasta dos decimales" });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("requiere permiso financiero antes de tocar datos", async () => {
    mocks.allowed = false;
    const result = await createTransactionAction({}, form({ source: "bank:bank-1", type: "expense", amount: "20", counterparty_account_id: "account-1" }));
    expect(result).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
  });

  it("rechaza anular un movimiento que no pertenece al dealer antes de validar motivo", async () => {
    mocks.adminFrom.mockImplementation((table: string) => query(() => ({ data: null, error: null }), table));
    const result = await voidTransactionAction({}, form({ transaction_id: "foreign", reason: "x" }));
    expect(result).toEqual({ error: "El movimiento no existe para este concesionario" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza anular movimientos automáticos sin invocar el RPC", async () => {
    mocks.adminFrom.mockImplementation((table: string) => query(() => ({ data: { origin_type: "automatic" }, error: null }), table));
    const result = await voidTransactionAction({}, form({ transaction_id: "transaction-1", reason: "Corrección autorizada" }));
    expect(result).toEqual({ error: "Este movimiento automático se anula desde su operación de origen" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("registra el egreso y contabiliza cuando tiene contrapartida", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", date: "2026-12-01", counterparty_account_id: "account-1",
      document_number: "FAC-1", reference: "REF-1"
    }));
    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(mocks.serverFrom).toHaveBeenCalledWith("transactions");
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", { p_transaction_id: "transaction-1", p_counterparty_account_id: "account-1" });
  });

  it("guarda documento y referencia y no contabiliza si falta contrapartida", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", date: "2026-12-01",
      document_number: "FAC-1", reference: "REF-1"
    }));
    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(mocks.serverFrom).toHaveBeenCalledWith("transactions");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("guarda con contrapartida null y sin asiento si el select envía __none", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", date: "2026-12-01",
      counterparty_account_id: "__none"
    }));
    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(insertedTransaction?.counterparty_account_id).toBeNull();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("permite seleccionar un concepto recién creado compatible con el movimiento", () => {
    const createdConcept = {
      id: "concept-new", name: "Combustible", scope: "gasto" as const,
      direction: "salida" as const, account_id: null
    };

    expect(compatibleTransactionConcepts([createdConcept], "bank", "expense")).toEqual([createdConcept]);
  });

  it("usa la cuenta del concepto del mismo dealer y deja el snapshot al trigger", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", date: "2026-12-01",
      conceptId: "concept-1", concept_name: "Nombre falsificado", account_id: "account-client",
      counterparty_account_id: "account-client"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1", posted: true });
    expect(insertedTransaction).toMatchObject({ concept_id: "concept-1" });
    expect(insertedTransaction?.counterparty_account_id).toBeNull();
    expect(insertedTransaction).not.toHaveProperty("concept_name");
    expect(insertedTransaction).not.toHaveProperty("account_id");
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "transaction-1", p_counterparty_account_id: "account-from-concept"
    });
  });

  it("contabiliza con la contrapartida elegida cuando el concepto no tiene cuenta", async () => {
    selectedConcept = { ...selectedConcept!, account_id: null };
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", date: "2026-12-01",
      conceptId: "concept-1", counterparty_account_id: "account-chosen"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1", posted: true });
    expect(insertedTransaction).toMatchObject({ concept_id: "concept-1", counterparty_account_id: "account-chosen" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", { p_transaction_id: "transaction-1", p_counterparty_account_id: "account-chosen" });
  });

  it("guarda el vínculo de concepto sin cuenta y no contabiliza", async () => {
    selectedConcept = { ...selectedConcept!, account_id: null };
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "concept-1"
    }));

    expect(result).toEqual({
      success: "Movimiento guardado sin asiento: el concepto «Gastos operativos» no tiene cuenta contable. Asígnale una en Contabilidad → Conceptos contables y contabiliza el movimiento desde «Sin asiento». No es necesario volver a registrarlo.",
      transactionId: "transaction-1",
      posted: false,
      postingReason: "El concepto seleccionado aún no tiene cuenta contable asignada"
    });
    expect(result).not.toMatchObject({ success: expect.stringContaining("transaction-1") });
    expect(insertedTransaction).toMatchObject({ concept_id: "concept-1" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it.each([
    ["ajeno", { dealer_id: "dealer-2" }],
    ["inactivo", { is_active: false }],
    ["ámbito incompatible", { scope: "caja" }],
    ["sentido incompatible", { direction: "entrada" }]
  ])("rechaza concepto %s sin insertar ni contabilizar", async (_case, overrides) => {
    selectedConcept = { ...selectedConcept!, ...overrides };
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "concept-1"
    }));

    expect(result).toEqual({ error: "El concepto seleccionado no es válido para este movimiento" });
    expect(mocks.serverFrom).not.toHaveBeenCalledWith("transactions");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza un concepto inexistente sin insertar ni contabilizar", async () => {
    selectedConcept = null;
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "missing"
    }));

    expect(result).toEqual({ error: "El concepto seleccionado no es válido para este movimiento" });
    expect(mocks.serverFrom).not.toHaveBeenCalledWith("transactions");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("conserva el flujo de movimiento sin concepto", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(insertedTransaction).not.toHaveProperty("concept_id");
    expect(insertedTransaction).not.toHaveProperty("concept_name");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("trata conceptId __none (Sin concepto del selector) como sin concepto", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "__none"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(insertedTransaction).not.toHaveProperty("concept_id");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("registra y contabiliza con contrapartida elegida a mano cuando el selector envía conceptId __none", async () => {
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "income", amount: "75", date: "2026-12-01",
      conceptId: "__none", counterparty_account_id: "account-1"
    }));

    expect(result).toEqual({ success: "Movimiento registrado", transactionId: "transaction-1" });
    expect(insertedTransaction?.counterparty_account_id).toBe("account-1");
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", { p_transaction_id: "transaction-1", p_counterparty_account_id: "account-1" });
  });

  it("muestra la explicación conocida del error de contabilización desde un mensaje seguro", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: null,
      error: { message: "Configure la cuenta contable del banco/caja o una regla contable genérica." }
    });
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "concept-1"
    }));

    expect(result).toEqual({
      success: "Movimiento guardado sin asiento: Configura la cuenta contable del banco/caja o una regla contable genérica. No es necesario volver a registrarlo; contabilízalo desde «Sin asiento» cuando lo resuelvas.",
      transactionId: "transaction-1",
      posted: false,
      postingReason: "Configura la cuenta contable del banco/caja o una regla contable genérica."
    });
    expect(insertedTransaction).toMatchObject({ concept_id: "concept-1" });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
  });

  it("no expone mensajes crudos del RPC al reportar un error de contabilización desconocido", async () => {
    const rawError = "No se pudo postear 123e4567-e89b-12d3-a456-426614174000: SELECT secret FROM private_table; stack at internal.post_manual_transaction";
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: rawError } });
    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "concept-1"
    }));

    expect(result).toEqual({
      success: "Movimiento guardado sin asiento: No se pudo contabilizar el evento. Revisa la configuración contable y el período. No es necesario volver a registrarlo; contabilízalo desde «Sin asiento» cuando lo resuelvas.",
      transactionId: "transaction-1",
      posted: false,
      postingReason: "No se pudo contabilizar el evento. Revisa la configuración contable y el período."
    });
    expect(JSON.stringify(result)).not.toContain(rawError);
    expect(JSON.stringify(result)).not.toContain("123e4567-e89b-12d3-a456-426614174000");
    expect(JSON.stringify(result)).not.toContain("private_table");
    expect(mocks.adminRpc).toHaveBeenCalledTimes(1);
  });

  it("indica la causa legible cuando el concepto aún no tiene cuenta contable asignada", async () => {
    const prevImpl = mocks.serverFrom.getMockImplementation();
    mocks.serverFrom.mockImplementation((table: string) =>
      table === "transaction_concepts"
        ? query(() => ({
            data: { id: "concept-no-acc", dealer_id: "dealer-1", name: "Comisión", scope: "banco", direction: "salida", is_active: true, account_id: null },
            error: null
          }), table)
        : prevImpl!(table)
    );

    const result = await createTransactionAction({}, form({
      source: "bank:bank-1", type: "expense", amount: "20", conceptId: "concept-no-acc"
    }));

    expect(result).toEqual({
      success: "Movimiento guardado sin asiento: el concepto «Comisión» no tiene cuenta contable. Asígnale una en Contabilidad → Conceptos contables y contabiliza el movimiento desde «Sin asiento». No es necesario volver a registrarlo.",
      transactionId: "transaction-1",
      posted: false,
      postingReason: "El concepto seleccionado aún no tiene cuenta contable asignada"
    });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("no preselecciona un concepto recién creado incompatible con el movimiento", () => {
    const gasto = { id: "concept-new", name: "Combustible", scope: "gasto" as const, direction: "salida" as const, account_id: null };
    const cobro = { id: "concept-in", name: "Cobro", scope: "banco" as const, direction: "entrada" as const, account_id: null };

    expect(shouldPreselectConcept(gasto, "bank", "expense")).toBe(true);
    expect(shouldPreselectConcept(gasto, "bank", "income")).toBe(false);
    expect(shouldPreselectConcept(cobro, "bank", "expense")).toBe(false);
  });

  it("contabiliza un movimiento pendiente con su contrapartida", async () => {
    const result = await postTransactionAction({}, form({ transaction_id: "transaction-1", counterparty_account_id: "account-1" }));
    expect(result).toEqual({ success: "Movimiento contabilizado" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("post_manual_transaction", {
      p_transaction_id: "transaction-1",
      p_counterparty_account_id: "account-1",
      p_exchange_rate: null
    });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "update",
      entity: "transaction",
      entityId: "transaction-1",
      dealerId: "dealer-1"
    }));
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
  });

  it("no consulta ni contabiliza si el permiso financiero es denegado", async () => {
    mocks.allowed = false;
    const result = await postTransactionAction({}, form({ transaction_id: "transaction-1", counterparty_account_id: "account-1" }));
    expect(result).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza movimientos de otro dealer antes del RPC", async () => {
    mocks.adminFrom.mockImplementation((table: string) => query(() => ({ data: null, error: null }), table));
    const result = await postTransactionAction({}, form({ transaction_id: "foreign", counterparty_account_id: "account-1" }));
    expect(result).toEqual({ error: "El movimiento no existe para este concesionario" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("rechaza contabilizar un movimiento que ya tiene asiento", async () => {
    mocks.adminFrom.mockImplementation((table: string) => query((_t, op) =>
      table === "transactions"
        ? { data: { id: "transaction-1", record_status: "active", origin_type: "manual" }, error: null }
        : { data: { id: "entry-1" }, error: null }, table));
    const result = await postTransactionAction({}, form({ transaction_id: "transaction-1", counterparty_account_id: "account-1" }));
    expect(result).toEqual({ error: "El movimiento ya está contabilizado" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("anula una transferencia como una unidad e invalida la vista de finanzas", async () => {
    const result = await voidTransferAction({}, form({
      transfer_group_id: "transfer-1",
      reason: "Transferencia duplicada"
    }));
    expect(result).toEqual({ success: "Transferencia anulada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("void_transfer", {
      p_dealer_id: "dealer-1",
      p_actor_id: "user-1",
      p_group_id: "transfer-1",
      p_reason: "Transferencia duplicada"
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance");
  });
});

