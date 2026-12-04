import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  rpc: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  permissionAllowed: true
}));

type QueryResult = { data?: unknown; error?: { message: string } | null };
type Query = {
  select: () => Query;
  insert: (row?: unknown) => Query;
  update: (row?: unknown) => Query;
  eq: () => Query;
  maybeSingle: () => Promise<QueryResult>;
  single: () => Promise<QueryResult>;
};

function tableMock(resultFor: (operation: "select" | "insert" | "update") => QueryResult): Query {
  let operation: "select" | "insert" | "update" = "select";
  const query: Query = {
    select: () => query,
    insert: () => { operation = "insert"; return query; },
    update: () => { operation = "update"; return query; },
    eq: () => query,
    maybeSingle: async () => resultFor(operation),
    single: async () => resultFor(operation)
  };
  return query;
}

vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.serverFrom, rpc: mocks.rpc })
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.adminFrom, rpc: mocks.adminRpc })
}));
vi.mock("@autiva/auth", () => ({ logAudit: mocks.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/server-action", () => ({
  withPermission: (_module: string, action: (formData: FormData, dealerId: string, userId: string) => Promise<unknown>) =>
    (_previous: unknown, formData: FormData) => mocks.permissionAllowed
      ? action(formData, "e6111111-1111-4111-8111-000000000001", "e6111111-1111-4111-8111-000000000901")
      : Promise.resolve({ error: "Acceso denegado. No tienes permisos para este módulo." })
}));

import {
  closeAccountingPeriodAction,
  createAccountingAccountAction,
  createAccountingPeriodAction,
  createJournalEntryAction,
  createJournalReasonAction,
  cloneJournalEntryAction,
  deleteJournalEntryAction,
  postJournalEntryAction,
  recoverFailedAccountingEventsAction,
  reopenAccountingPeriodAction,
  retryAccountingEventAction,
  reverseJournalEntryAction,
  updateJournalEntryAction,
  updateAccountingAccountAction
} from "@/app/(dashboard)/accounting/actions";

const accountA = "e6111111-1111-4111-8111-000000000101";
const accountB = "e6111111-1111-4111-8111-000000000102";

function form(overrides: Record<string, string> = {}) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(overrides)) formData.set(key, value);
  return formData;
}

describe("accounting actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.permissionAllowed = true;
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { id: accountA }, error: null })));
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "insert" ? { data: { id: "created-1" }, error: null } : { data: null, error: null }
    ));
    mocks.rpc.mockResolvedValue({ data: "entry-1", error: null });
    mocks.adminRpc.mockResolvedValue({ data: "entry-1", error: null });
  });

  it("rechaza un tipo de cuenta inválido", async () => {
    const result = await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "other" }));
    expect(result).toEqual({ error: "Tipo de cuenta inválido" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("recupera el lote del dealer de sesión sin aceptar un dealer del formulario", async () => {
    mocks.adminRpc.mockResolvedValue({
      data: {
        failed_at_start: 31,
        attempted: 25,
        recovered: 20,
        still_failed: 11,
        not_attempted_limit: 6,
        skipped_concurrent: 0,
        batch_limit: 25
      },
      error: null
    });

    const result = await recoverFailedAccountingEventsAction({}, form({ dealer_id: "dealer-ajeno" }));

    expect(mocks.adminRpc).toHaveBeenCalledWith("recover_failed_accounting_events", {
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_limit: 25
    });
    expect(result).toEqual({
      success: expect.stringContaining("25 de 31"),
      recovery: expect.objectContaining({ attempted: 25, recovered: 20, still_failed: 11 })
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/accounting");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/accounting/event-reconciliation");
  });

  it("no expone el error interno del RPC de recuperación", async () => {
    mocks.adminRpc.mockResolvedValue({ data: null, error: { message: "db internals" } });

    const result = await recoverFailedAccountingEventsAction({}, form());

    expect(result).toEqual({ error: "No se pudo completar la recuperación. Inténtalo más tarde." });
  });

  it("rechaza una cuenta padre de otro dealer", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: null, error: null })));
    const result = await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "asset", parent_id: "foreign" }));
    expect(result).toEqual({ error: "Cuenta padre no encontrada" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("crea la cuenta con auditoría", async () => {
    const result = await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "asset" }));
    expect(result).toEqual({ success: "Cuenta contable creada", account: { id: "created-1", code: "1100", name: "Caja" } });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "accounting_account", entityId: "created-1" }));
  });

  it("exige permiso financiero para actualizar cuentas", async () => {
    mocks.permissionAllowed = false;
    const result = await updateAccountingAccountAction({}, form({ account_id: accountA, name: "Nueva" }));
    expect(result).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("rechaza una cuenta padre de otro dealer al actualizar", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: null, error: null })));
    const result = await updateAccountingAccountAction({}, form({ account_id: accountA, parent_id: "foreign" }));
    expect(result).toEqual({ error: "Cuenta padre no encontrada" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("actualiza una cuenta y registra la auditoría", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "update" ? { data: { id: accountA }, error: null } : { data: null, error: null }
    ));
    const result = await updateAccountingAccountAction({}, form({
      account_id: accountA, name: "Caja principal", parent_id: "", is_postable: "false"
    }));
    expect(result).toEqual({ success: "Cuenta contable actualizada" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({
      action: "update", entity: "accounting_account", entityId: accountA,
      meta: { name: "Caja principal", parent_id: null, is_postable: false }
    }));
  });

  it("rechaza un período con fechas invertidas", async () => {
    const result = await createAccountingPeriodAction({}, form({ name: "2026", starts_on: "2026-12-31", ends_on: "2026-01-01" }));
    expect(result).toEqual({ error: "La fecha final debe ser posterior a la inicial" });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  it("rechaza un asiento USD sin tasa", async () => {
    const result = await createJournalEntryAction({}, form({
      entry_date: "2026-03-01", description: "Venta", debit_account_id: accountA, credit_account_id: accountB,
      amount: "100", currency: "USD"
    }));
    expect(result).toEqual({ error: "Tasa de cambio requerida" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("crea un asiento balanceado con conversión base", async () => {
    const result = await createJournalEntryAction({}, form({
      entry_date: "2026-03-01", description: "Venta", debit_account_id: accountA, credit_account_id: accountB,
      amount: "100", currency: "USD", exchange_rate: "60.5"
    }));
    expect(result).toEqual({ success: "Asiento creado en borrador" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_journal_entry", {
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_entry: expect.objectContaining({
        entry_date: "2026-03-01",
        lines: [
          expect.objectContaining({ account_id: accountA, debit: 100, credit: 0, base_debit: 6050, base_credit: 0 }),
          expect.objectContaining({ account_id: accountB, debit: 0, credit: 100, base_debit: 0, base_credit: 6050 })
        ]
      })
    });
  });

  it("crea un asiento con varias líneas, motivo y número de documento", async () => {
    const lines = [
      { account_id: accountA, debit: 70, credit: 0, memo: "Parte uno" },
      { account_id: accountA, debit: 30, credit: 0, memo: "Parte dos" },
      { account_id: accountB, debit: 0, credit: 100, memo: "Contrapartida" }
    ];
    const result = await createJournalEntryAction({}, form({
      entry_date: "2026-03-01", description: "Asiento", currency: "DOP",
      reason: "Reclasificación", document_number: "DOC-12", lines: JSON.stringify(lines)
    }));
    expect(result).toEqual({ success: "Asiento creado en borrador" });
    expect(mocks.rpc).toHaveBeenCalledWith("create_journal_entry", {
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_entry: expect.objectContaining({
        reason: "Reclasificación", document_number: "DOC-12",
        lines: [
          expect.objectContaining({ account_id: accountA, debit: 70, credit: 0, memo: "Parte uno", base_debit: 70 }),
          expect.objectContaining({ account_id: accountA, debit: 30, credit: 0, memo: "Parte dos", base_debit: 30 }),
          expect.objectContaining({ account_id: accountB, debit: 0, credit: 100, memo: "Contrapartida", base_credit: 100 })
        ]
      })
    });
  });

  it("exige permiso financiero para las acciones de diario", async () => {
    mocks.permissionAllowed = false;
    const input = form({ entry_id: "entry-1", entry_date: "2026-03-01", description: "Ajuste", lines: "[]" });

    await expect(updateJournalEntryAction({}, input)).resolves.toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    await expect(deleteJournalEntryAction({}, input)).resolves.toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    await expect(cloneJournalEntryAction({}, input)).resolves.toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("actualiza las líneas del borrador preservando moneda y calculando importes base con la tasa", async () => {
    const lines = [
      { account_id: accountA, debit: 100, credit: 0, currency: "USD", exchange_rate: 58.5, memo: "Cargo" },
      { account_id: accountB, debit: 0, credit: 100, currency: "USD", exchange_rate: 58.5, memo: "Abono" }
    ];
    const result = await updateJournalEntryAction({}, form({
      entry_id: "entry-1", entry_date: "2026-03-01", description: "Ajuste", currency: "USD",
      exchange_rate: "58.5", reason: "Reclasificación", document_number: "DOC-13", lines: JSON.stringify(lines)
    }));

    expect(result).toEqual({ success: "Borrador actualizado" });
    expect(mocks.rpc).toHaveBeenCalledWith("update_journal_entry_draft", {
      p_entry_id: "entry-1",
      p_entry: { entry_date: "2026-03-01", description: "Ajuste", reason: "Reclasificación", document_number: "DOC-13" },
      p_lines: [
        expect.objectContaining({ account_id: accountA, currency: "USD", exchange_rate: 58.5, base_debit: 5850, base_credit: 0 }),
        expect.objectContaining({ account_id: accountB, currency: "USD", exchange_rate: 58.5, base_debit: 0, base_credit: 5850 })
      ]
    });
  });

  it("rechaza editar, eliminar o clonar un asiento de otro dealer", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: null, error: null })));
    const input = form({ entry_id: "foreign-entry", entry_date: "2026-03-01", description: "Ajuste", lines: "[]" });

    await expect(updateJournalEntryAction({}, input)).resolves.toEqual({ error: "Asiento no encontrado" });
    await expect(deleteJournalEntryAction({}, input)).resolves.toEqual({ error: "Asiento no encontrado" });
    await expect(cloneJournalEntryAction({}, input)).resolves.toEqual({ error: "Asiento no encontrado" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("crea un motivo contable", async () => {
    const result = await createJournalReasonAction({}, form({ name: "Ajuste de inventario" }));

    expect(result).toEqual({ success: "Motivo creado", reason: "Ajuste de inventario" });
    expect(mocks.adminFrom).toHaveBeenCalledWith("journal_reasons");
  });

  it("contabiliza un asiento y audita el cambio", async () => {
    const result = await postJournalEntryAction({}, form({ entry_id: "entry-1" }));
    expect(result).toEqual({ success: "Asiento contabilizado" });
    expect(mocks.rpc).toHaveBeenCalledWith("post_journal_entry", { p_entry_id: "entry-1" });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ meta: { to: "posted" } }));
  });

  it("exige motivo para reversar", async () => {
    const result = await reverseJournalEntryAction({}, form({ entry_id: "entry-1", reversal_date: "2026-03-02" }));
    expect(result).toEqual({ error: "Motivo del reverso requerido" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("exige motivo para cerrar un período", async () => {
    const result = await closeAccountingPeriodAction({}, form({ period_id: "period-1" }));
    expect(result).toEqual({ error: "Motivo de cierre requerido" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("cierra un período con motivo", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const result = await closeAccountingPeriodAction({}, form({ period_id: "period-1", reason: "Cierre mensual" }));
    expect(result).toEqual({ success: "Período cerrado" });
    expect(mocks.rpc).toHaveBeenCalledWith("close_accounting_period", { p_period_id: "period-1", p_reason: "Cierre mensual" });
  });

  it("reabre un período con motivo", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    const result = await reopenAccountingPeriodAction({}, form({ period_id: "period-1", reason: "Ajuste autorizado" }));
    expect(result).toEqual({ success: "Período reabierto" });
    expect(mocks.rpc).toHaveBeenCalledWith("reopen_accounting_period", { p_period_id: "period-1", p_reason: "Ajuste autorizado" });
  });

  it("no procesa un evento contable que no pertenece al dealer", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: null, error: null })));

    const result = await retryAccountingEventAction({}, form({ event_id: "foreign-event" }));

    expect(result).toEqual({ error: "Evento no encontrado" });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
});
