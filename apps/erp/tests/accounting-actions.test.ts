import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  serverFrom: vi.fn(),
  adminFrom: vi.fn(),
  rpc: vi.fn(),
  adminRpc: vi.fn(),
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
  accountUpdate: null as unknown,
  permissionAllowed: true
}));

type QueryResult = { data?: unknown; error?: { message: string; code?: string } | null };
type Query = {
  select: () => Query;
  insert: (row?: unknown) => Query;
  update: (row?: unknown) => Query;
  eq: () => Query;
  is: () => Query;
  neq: () => Query;
  order: () => Query;
  limit: () => Promise<QueryResult>;
  maybeSingle: () => Promise<QueryResult>;
  single: () => Promise<QueryResult>;
};

function tableMock(resultFor: (operation: "select" | "insert" | "update") => QueryResult): Query {
  let operation: "select" | "insert" | "update" = "select";
  const query: Query = {
    select: () => query,
    insert: () => { operation = "insert"; return query; },
    update: (row) => { mocks.accountUpdate = row; operation = "update"; return query; },
    eq: () => query,
    is: () => query,
    neq: () => query,
    order: () => query,
    limit: async () => resultFor(operation),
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
  previewAccountingPeriodCloseAction,
  previewAccountingYearCloseAction,
  closeAccountingYearAction,
  recoverFailedAccountingEventsAction,
  reopenAccountingPeriodAction,
  retryAccountingEventAction,
  reverseJournalEntryAction,
  saveAccountingPostingRuleAction,
  updateJournalEntryAction,
  updateAccountingAccountAction
} from "@/app/(dashboard)/accounting/actions";
import { saveYearCloseResultAccountAction } from "@/app/(dashboard)/accounting/settings/actions";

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
    mocks.accountUpdate = null;
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { id: accountA }, error: null })));
    mocks.adminFrom.mockImplementation(() => tableMock((operation) =>
      operation === "insert" ? { data: { id: "created-1" }, error: null } : { data: null, error: null }
    ));
    mocks.rpc.mockResolvedValue({ data: "entry-1", error: null });
    mocks.adminRpc.mockResolvedValue({ data: "entry-1", error: null });
  });

  it("guarda una regla solo si el rol corresponde al evento", async () => {
    const result = await saveAccountingPostingRuleAction({}, form({ event_type: "transfer", role: "sales_revenue", account_id: accountA }));
    expect(result).toEqual({ error: "El rol elegido no se usa en las reglas de ese evento. Elige uno de los roles que ofrece la lista." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();

    const saved = await saveAccountingPostingRuleAction({}, form({ event_type: "transfer", role: "bank", account_id: accountA }));
    expect(saved).toEqual({ success: "Regla guardada" });
    expect(mocks.adminRpc).toHaveBeenCalledWith("save_accounting_posting_rules", {
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_rows: [{ event_type: "transfer", role: "bank", account_id: accountA }]
    });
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

  describe("cuenta padre del mismo tipo", () => {
    const parentRow = { id: accountB, code: "4000", name: "Ingresos", type: "income" };

    function selects(...results: QueryResult[]) {
      const queue = [...results];
      mocks.serverFrom.mockImplementation(() => tableMock(() => queue.shift() ?? { data: null, error: null }));
    }

    it("rechaza crear una cuenta de Activo bajo un padre de Ingreso", async () => {
      selects({ data: parentRow, error: null });
      const result = await createAccountingAccountAction({}, form({ code: "1106", name: "Caja Taller", type: "asset", parent_id: accountB })) as { error?: string };
      expect(result.error).toBe("La cuenta padre 4000 · Ingresos es de tipo Ingreso y esta cuenta es de tipo Activo. Una cuenta debe colgar de otra del mismo tipo.");
      expect(mocks.adminFrom).not.toHaveBeenCalled();
    });

    it("permite crear una cuenta bajo un padre del mismo tipo", async () => {
      selects({ data: { ...parentRow, type: "asset", code: "1100", name: "Efectivo" }, error: null });
      const result = await createAccountingAccountAction({}, form({ code: "1106", name: "Caja Taller", type: "asset", parent_id: accountB }));
      expect(result).toMatchObject({ success: "Cuenta contable creada" });
    });

    it("rechaza mover una cuenta bajo un padre de otro tipo", async () => {
      selects({ data: parentRow, error: null }, { data: { type: "asset", parent_id: null }, error: null });
      const result = await updateAccountingAccountAction({}, form({ account_id: accountA, parent_id: accountB })) as { error?: string };
      expect(result.error).toContain("es de tipo Ingreso y esta cuenta es de tipo Activo");
      expect(mocks.adminFrom).not.toHaveBeenCalled();
    });

    it("no bloquea editar una cuenta cuyo padre heredado es de otro tipo si el padre no cambia", async () => {
      selects({ data: parentRow, error: null }, { data: { type: "asset", parent_id: accountB }, error: null });
      mocks.adminFrom.mockImplementation(() => tableMock(() => ({ data: { id: accountA }, error: null })));
      const result = await updateAccountingAccountAction({}, form({ account_id: accountA, name: "Caja Taller 2", parent_id: accountB }));
      expect(result).toEqual({ success: "Cuenta contable actualizada" });
      expect(mocks.accountUpdate).toEqual({ name: "Caja Taller 2", parent_id: accountB });
    });

    it("responde «Cuenta no encontrada» si la cuenta a mover no existe", async () => {
      selects({ data: parentRow, error: null }, { data: null, error: null });
      expect(await updateAccountingAccountAction({}, form({ account_id: accountA, parent_id: accountB }))).toEqual({ error: "Cuenta no encontrada" });
    });
  });

  it("crea la cuenta con auditoría", async () => {
    const result = await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "asset" }));
    expect(result).toEqual({ success: "Cuenta contable creada", account: { id: "created-1", code: "1100", name: "Caja" } });
    expect(mocks.logAudit).toHaveBeenCalledWith(expect.objectContaining({ entity: "accounting_account", entityId: "created-1" }));
  });

  it("explica en español que el código de cuenta ya existe, sin mostrar el error de Postgres", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock(() => ({
      data: null,
      error: { code: "23505", message: 'duplicate key value violates unique constraint "accounting_accounts_dealer_id_code_key"' }
    })));
    const result = await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "asset" }));
    expect(result).toEqual({ error: "Ya existe una cuenta con el código 1100 en el catálogo. Usa otro código." });
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("deja pasar otros errores de base de datos al crear una cuenta", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock(() => ({ data: null, error: { code: "23514", message: "otro problema" } })));
    expect(await createAccountingAccountAction({}, form({ code: "1100", name: "Caja", type: "asset" }))).toEqual({ error: "otro problema" });
  });

  it("exige permiso financiero para actualizar cuentas", async () => {
    mocks.permissionAllowed = false;
    const result = await updateAccountingAccountAction({}, form({ account_id: accountA, name: "Nueva" }));
    expect(result).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });

  describe("cierre anual", () => {
    const dealerId = "e6111111-1111-4111-8111-000000000001";
    const actorId = "e6111111-1111-4111-8111-000000000901";
    const inputFor = (closing: boolean) => form({
      fiscal_year: "2026",
      result_account_id: accountA,
      ...(closing ? { expected_result_account_id: accountA } : {}),
      ...(closing ? { reason: "Cierre" } : {})
    });

    function setActor(profile: { dealer_id: string; is_active: boolean; role: string } | null) {
      mocks.adminFrom.mockImplementation((table: string) =>
        table === "profiles"
          ? tableMock(() => ({ data: profile, error: null }))
          : tableMock(() => ({ data: null, error: null }))
      );
    }

    it.each([
      ["preview", previewAccountingYearCloseAction, inputFor(false)],
      ["ejecución", closeAccountingYearAction, inputFor(true)]
    ] as const)("rechaza actor inactivo antes del RPC admin en %s", async (_label, action, input) => {
      setActor({ dealer_id: dealerId, is_active: false, role: "owner" });

      await expect(action({}, input)).resolves.toMatchObject({ error: expect.any(String) });

      expect(mocks.adminRpc).not.toHaveBeenCalled();
    });

    it.each([
      ["preview", previewAccountingYearCloseAction, inputFor(false)],
      ["ejecución", closeAccountingYearAction, inputFor(true)]
    ] as const)("rechaza actor de otro dealer antes del RPC admin en %s", async (_label, action, input) => {
      setActor({ dealer_id: "e6111111-1111-4111-8111-000000000002", is_active: true, role: "owner" });

      await expect(action({}, input)).resolves.toMatchObject({ error: expect.any(String) });

      expect(mocks.adminRpc).not.toHaveBeenCalled();
    });

    it.each([
      ["preview", previewAccountingYearCloseAction, inputFor(false)],
      ["ejecución", closeAccountingYearAction, inputFor(true)]
    ] as const)("conserva el permiso finance antes del RPC admin en %s", async (_label, action, input) => {
      mocks.permissionAllowed = false;

      await expect(action({}, input)).resolves.toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });

      expect(mocks.adminRpc).not.toHaveBeenCalled();
    });

    it.each([
      ["preview", previewAccountingYearCloseAction, inputFor(false)],
      ["ejecución", closeAccountingYearAction, inputFor(true)]
    ] as const)("permite actor finance activo del dealer en %s", async (_label, action, input) => {
      setActor({ dealer_id: dealerId, is_active: true, role: "owner" });

      await action({}, input);

      expect(mocks.adminRpc).toHaveBeenCalled();
      expect(mocks.adminRpc.mock.calls[0]?.[0]).toBe(
        _label === "preview" ? "preview_accounting_year_close" : "close_accounting_year"
      );
      expect(mocks.adminRpc).toHaveBeenCalledWith(
        _label === "preview" ? "preview_accounting_year_close" : "close_accounting_year",
        _label === "preview"
          ? { p_dealer_id: dealerId, p_fiscal_year: 2026 }
          : {
              p_dealer_id: dealerId,
              p_year: 2026,
              p_reason: "Cierre",
              p_actor_id: actorId,
              p_close_open_periods: false,
              p_expected_result_account_id: accountA
            }
      );
      expect(dealerId).toBe("e6111111-1111-4111-8111-000000000001");
      expect(actorId).toBe("e6111111-1111-4111-8111-000000000901");
    });

    it("no ejecuta el cierre sin UUID de cuenta esperado del preview", async () => {
      setActor({ dealer_id: dealerId, is_active: true, role: "owner" });

      await expect(closeAccountingYearAction({}, form({ fiscal_year: "2026", reason: "Cierre" })))
        .resolves.toMatchObject({ error: expect.stringContaining("vista previa") });

      expect(mocks.adminRpc).not.toHaveBeenCalled();
    });
  });

  it("guarda la cuenta configurada usando el dealer de sesión y la RPC de settings", async () => {
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles"
        ? tableMock(() => ({
            data: { dealer_id: "e6111111-1111-4111-8111-000000000001", is_active: true },
            error: null
          }))
        : tableMock(() => ({ data: null, error: null }))
    );

    await expect(saveYearCloseResultAccountAction({}, form({
      account_id: accountA,
      dealer_id: "e6111111-1111-4111-8111-000000000002"
    }))).resolves.toEqual({ success: "Cuenta operativa del cierre anual guardada." });

    expect(mocks.adminRpc).toHaveBeenCalledWith("set_dealer_year_close_result_account", {
      p_dealer_id: "e6111111-1111-4111-8111-000000000001",
      p_account_id: accountA
    });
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

  describe("número de documento repetido", () => {
    const lines = JSON.stringify([
      { account_id: accountA, debit: 100, credit: 0 },
      { account_id: accountB, debit: 0, credit: 100 }
    ]);
    const base = { entry_date: "2026-03-01", description: "Asiento", currency: "DOP", lines };

    it("avisa al crear pero guarda el asiento", async () => {
      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [{ entry_no: 12 }, { entry_no: 30 }], error: null })));
      const result = await createJournalEntryAction({}, form({ ...base, document_number: "FAC-77" }));
      expect(result).toEqual({
        success: "Asiento creado en borrador. Aviso: el documento «FAC-77» ya aparece en los asientos #12, #30. Revisa que no sea un duplicado."
      });
      expect(mocks.rpc).toHaveBeenCalledWith("create_journal_entry", expect.anything());
    });

    it("usa singular con un solo asiento y recorta la lista larga", async () => {
      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [{ entry_no: 5 }], error: null })));
      await expect(createJournalEntryAction({}, form({ ...base, document_number: "FAC-1" })))
        .resolves.toEqual({ success: expect.stringContaining("ya aparece en el asiento #5.") });

      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [1, 2, 3, 4].map((entry_no) => ({ entry_no })), error: null })));
      await expect(createJournalEntryAction({}, form({ ...base, document_number: "FAC-2" })))
        .resolves.toEqual({ success: expect.stringContaining("#1, #2, #3 y otros.") });
    });

    it("avisa al actualizar un borrador", async () => {
      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [{ entry_no: 8 }], error: null })));
      const result = await updateJournalEntryAction({}, form({ ...base, entry_id: "entry-1", document_number: "FAC-77" }));
      expect(result).toEqual({ success: expect.stringMatching(/^Borrador actualizado\. Aviso: .*«FAC-77».*#8/) });
    });

    it("confirma el alta guardada si falla la verificación de duplicados, sin exponer el error", async () => {
      const filters: Array<[string, string, unknown]> = [];
      mocks.serverFrom.mockImplementation((table: string) => {
        const query = {
          select: vi.fn(() => query),
          eq: vi.fn((column: string, value: unknown) => { filters.push([table, column, value]); return query; }),
          is: vi.fn(() => query),
          neq: vi.fn(() => query),
          order: vi.fn(() => query),
          limit: vi.fn(async () => ({ data: null, error: { message: "private database detail" } }))
        };
        return query;
      });

      const result = await createJournalEntryAction({}, form({ ...base, document_number: "FAC-77" }));

      expect(result).toEqual({
        success: "Asiento creado en borrador. El asiento sí se guardó, pero no se pudo verificar si el documento está duplicado; no vuelvas a guardarlo."
      });
      expect(JSON.stringify(result)).not.toContain("private database detail");
      expect(filters).toContainEqual(["journal_entries", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
      expect(mocks.rpc).toHaveBeenCalledWith("create_journal_entry", expect.anything());
    });

    it("confirma la edición guardada si falla la verificación de duplicados", async () => {
      let calls = 0;
      mocks.serverFrom.mockImplementation(() => tableMock(() => {
        calls += 1;
        return calls === 1
          ? { data: { id: "entry-1" }, error: null }
          : { data: null, error: { message: "private database detail" } };
      }));

      const result = await updateJournalEntryAction({}, form({ ...base, entry_id: "entry-1", document_number: "FAC-77" }));

      expect(result).toEqual({
        success: "Borrador actualizado. El asiento sí se guardó, pero no se pudo verificar si el documento está duplicado; no vuelvas a guardarlo."
      });
      expect(JSON.stringify(result)).not.toContain("private database detail");
      expect(mocks.rpc).toHaveBeenCalledWith("update_journal_entry_draft", expect.anything());
    });

    it("no avisa sin número de documento ni cuando no hay repetidos", async () => {
      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [{ entry_no: 8 }], error: null })));
      await expect(createJournalEntryAction({}, form(base))).resolves.toEqual({ success: "Asiento creado en borrador" });

      mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: [], error: null })));
      await expect(createJournalEntryAction({}, form({ ...base, document_number: "FAC-NUEVA" })))
        .resolves.toEqual({ success: "Asiento creado en borrador" });
    });

    it("si falla el RPC devuelve el error sin consultar duplicados", async () => {
      mocks.rpc.mockResolvedValue({ data: null, error: { message: "Período cerrado" } });
      const result = await createJournalEntryAction({}, form({ ...base, document_number: "FAC-77" }));
      expect(result).toEqual({ error: "Período cerrado" });
      expect(mocks.serverFrom).not.toHaveBeenCalled();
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

  it.each(["manual_transaction", "transaction_transfer"])("no reversa desde Asientos un asiento de origen %s", async (sourceType) => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { source_type: sourceType }, error: null })));
    const result = await reverseJournalEntryAction({}, form({ entry_id: "entry-1", reversal_date: "2026-03-02", reason: "Error" }));
    expect(result).toEqual({ error: expect.stringContaining("Anula el movimiento") });
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it.each([
    ["petty_cash_disbursement", "vale de caja chica"],
    ["petty_cash_replenishment", "reposición de caja chica"]
  ])("no reversa desde Asientos un asiento de origen %s y no promete una anulación que no existe", async (sourceType, label) => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { source_type: sourceType }, error: null })));
    const result = await reverseJournalEntryAction({}, form({ entry_id: "entry-1", reversal_date: "2026-03-02", reason: "Error" }));
    expect(result).toEqual({ error: expect.stringContaining(label) });
    expect(result.error).toContain("no se reversa a mano");
    expect(result.error).not.toMatch(/anula el vale/i);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });

  it("reversa un asiento de otro origen", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: { source_type: "manual" }, error: null })));
    mocks.rpc.mockResolvedValue({ data: "reversal-1", error: null });
    const result = await reverseJournalEntryAction({}, form({ entry_id: "entry-1", reversal_date: "2026-03-02", reason: "Error" }));
    expect(result).toEqual({ success: "Asiento reversado" });
    expect(mocks.rpc).toHaveBeenCalledWith("reverse_journal_entry", { p_entry_id: "entry-1", p_date: "2026-03-02", p_reason: "Error" });
  });

  it("rechaza reversar un asiento inexistente", async () => {
    mocks.serverFrom.mockImplementation(() => tableMock(() => ({ data: null, error: null })));
    const result = await reverseJournalEntryAction({}, form({ entry_id: "entry-x", reversal_date: "2026-03-02", reason: "Error" }));
    expect(result).toEqual({ error: "Asiento no encontrado" });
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

  it("previsualiza requisitos mensuales solo para actor finance activo y período seleccionado", async () => {
    const periodId = "e6111111-1111-4111-8111-000000000201";
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles"
        ? tableMock(() => ({ data: { dealer_id: "e6111111-1111-4111-8111-000000000001", is_active: true }, error: null }))
        : tableMock(() => ({ data: null, error: null }))
    );
    const preview = { period_id: periodId, can_close: false, requirements: [] };
    mocks.rpc.mockResolvedValue({ data: preview, error: null });

    const result = await previewAccountingPeriodCloseAction({}, form({ period_id: periodId }));

    expect(result).toEqual({ success: "Vista previa del cierre mensual calculada", preview });
    expect(mocks.adminFrom).toHaveBeenCalledWith("profiles");
    expect(mocks.rpc).toHaveBeenCalledWith("preview_accounting_period_close", { p_period_id: periodId });
  });

  it("no consulta requisitos mensuales sin permiso o sin período seleccionado", async () => {
    mocks.permissionAllowed = false;
    await expect(previewAccountingPeriodCloseAction({}, form({ period_id: "period-1" })))
      .resolves.toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.rpc).not.toHaveBeenCalled();

    mocks.permissionAllowed = true;
    mocks.adminFrom.mockImplementation((table: string) =>
      table === "profiles"
        ? tableMock(() => ({ data: { dealer_id: "e6111111-1111-4111-8111-000000000001", is_active: true }, error: null }))
        : tableMock(() => ({ data: null, error: null }))
    );
    await expect(previewAccountingPeriodCloseAction({}, form()))
      .resolves.toEqual({ error: "Período no encontrado" });
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("rechaza previsualizar si el actor no está activo en el dealer de la sesión", async () => {
    mocks.adminFrom.mockImplementation(() => tableMock(() => ({
      data: { dealer_id: "e6111111-1111-4111-8111-000000000002", is_active: true },
      error: null
    })));

    const result = await previewAccountingPeriodCloseAction({}, form({ period_id: "e6111111-1111-4111-8111-000000000201" }));

    expect(result).toEqual({ error: "Tu usuario no está activo en este concesionario." });
    expect(mocks.rpc).not.toHaveBeenCalled();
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

  it("no lee ni procesa cuando falta permiso financiero", async () => {
    mocks.permissionAllowed = false;

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    const result = await retryDocumentAccountingEventAction({}, form({
      event_id: "event-a", source_type: "invoice_revenue", source_id: "invoice-a"
    }));

    expect(result).toEqual({ error: "Acceso denegado. No tienes permisos para este módulo." });
    expect(mocks.serverFrom).not.toHaveBeenCalled();
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("no procesa un evento de otro dealer u origen", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      expect(table).toBe("accounting_event_outbox");
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({ data: null, error: null }))
      };
      return query;
    });

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    const result = await retryDocumentAccountingEventAction({}, form({
      event_id: "event-a", source_type: "invoice_revenue", source_id: "invoice-foreign"
    }));

    expect(result).toEqual({ error: "Evento no encontrado para este origen." });
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });

  it("reintenta solo el evento failed exacto y no expone last_error previo", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({
          data: table === "accounting_event_outbox"
            ? { id: "event-a", event_type: "source_reversal", status: "failed", source_type: "invoice_revenue", source_id: "invoice-a" }
            : table === "invoices" ? { id: "invoice-a" } : null,
          error: null
        }))
      };
      return query;
    });
    mocks.adminRpc.mockRejectedValue(new Error("SQL private details"));
    mocks.adminFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { status: "failed", last_error: "No hay reglas contables para el evento sale_credit." }, error: null })
              })
            })
          })
        })
      })
    }));

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    const result = await retryDocumentAccountingEventAction({}, form({
      event_id: "event-a", source_type: "invoice_revenue", source_id: "invoice-a", event_type: "sale_credit"
    }));

    expect(result).toEqual({ error: "Falta configurar una regla contable para este tipo de evento." });
    expect(mocks.adminRpc).toHaveBeenCalledWith("process_accounting_event", { p_outbox_id: "event-a" });
    expect(JSON.stringify(result)).not.toContain("SQL");
    expect(JSON.stringify(result)).not.toContain("OLD");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/invoices/invoice-a");
  });

  it("trata un source_reversal procesado sin asiento como no-op terminal, sin auditar creación", async () => {
    mocks.serverFrom.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        maybeSingle: vi.fn(async () => ({
          data: table === "accounting_event_outbox"
            ? { id: "event-reversal", event_type: "source_reversal", status: "failed", source_type: "invoice_revenue", source_id: "invoice-a" }
            : table === "invoices" ? { id: "invoice-a" } : null,
          error: null
        }))
      };
      return query;
    });
    mocks.adminRpc.mockResolvedValue({ data: null, error: null });
    mocks.adminFrom.mockImplementation(() => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { status: "processed", processed_entry_id: null, last_error: null }, error: null })
              })
            })
          })
        })
      })
    }));

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    const result = await retryDocumentAccountingEventAction({}, form({
      event_id: "event-reversal", source_type: "invoice_revenue", source_id: "invoice-a"
    }));

    expect(result).toEqual({ success: "Sin asiento que reversar" });
    expect(result).not.toHaveProperty("error");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/invoices/invoice-a");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/accounting");
    expect(mocks.logAudit).not.toHaveBeenCalled();
  });
  it("relee el pago y la cuenta CxC del tenant tras retry para revalidar la ruta propia", async () => {
    const rows: Record<string, unknown> = {
      accounting_event_outbox: { id: "event-payment", event_type: "customer_collection", status: "failed", source_type: "payment_collection", source_id: "payment-a" },
      payments: { id: "payment-a", receivable_id: "receivable-a" },
      receivables: { id: "receivable-a" }
    };
    const filters: Array<[string, string, unknown]> = [];
    mocks.serverFrom.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn((column: string, value: unknown) => { filters.push([table, column, value]); return query; }),
        maybeSingle: vi.fn(async () => ({ data: rows[table] ?? null, error: null }))
      };
      return query;
    });
    mocks.adminRpc.mockResolvedValue({ data: "entry-payment", error: null });
    mocks.adminFrom.mockImplementation(() => tableMock(() => ({ data: { status: "processed", last_error: null, processed_entry_id: "entry-payment" }, error: null })));

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    const result = await retryDocumentAccountingEventAction({}, form({
      event_id: "event-payment", source_type: "payment_collection", source_id: "payment-a", return_path: "/invoices/arbitrary-id"
    }));

    expect(result).toEqual({ success: "Evento contabilizado" });
    expect(filters).toContainEqual(["payments", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
    expect(filters).toContainEqual(["receivables", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance/receivables/receivable-a");
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith("/invoices/arbitrary-id");
  });

  it("resuelve el detalle 606 por documento del dealer y no admite ruta arbitraria", async () => {
    const rows: Record<string, unknown> = {
      accounting_event_outbox: { id: "event-document", event_type: "purchase_credit", status: "failed", source_type: "supplier_tax_document", source_id: "document-a" },
      supplier_tax_documents: { id: "document-a" }
    };
    const filters: Array<[string, string, unknown]> = [];
    mocks.serverFrom.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn((column: string, value: unknown) => { filters.push([table, column, value]); return query; }),
        maybeSingle: vi.fn(async () => ({ data: rows[table] ?? null, error: null }))
      };
      return query;
    });
    mocks.adminRpc.mockResolvedValue({ data: "entry-document", error: null });

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    await retryDocumentAccountingEventAction({}, form({
      event_id: "event-document", source_type: "supplier_tax_document", source_id: "document-a", return_path: "/finance/expenses/forged"
    }));

    expect(filters).toContainEqual(["supplier_tax_documents", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance/expenses/document-a");
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith("/finance/expenses/forged");
  });

  it("resuelve el pago suplidor por payment.id y verifica pago y payable en el dealer", async () => {
    const rows: Record<string, unknown> = {
      accounting_event_outbox: { id: "event-supplier-payment", event_type: "supplier_payment_withholding", status: "failed", source_type: "payment_supplier", source_id: "supplier-payment-a" },
      payments: { id: "supplier-payment-a", payable_id: "payable-a" },
      payables: { id: "payable-a" }
    };
    const filters: Array<[string, string, unknown]> = [];
    mocks.serverFrom.mockImplementation((table: string) => {
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn((column: string, value: unknown) => { filters.push([table, column, value]); return query; }),
        maybeSingle: vi.fn(async () => ({ data: rows[table] ?? null, error: null }))
      };
      return query;
    });
    mocks.adminRpc.mockResolvedValue({ data: "entry-supplier-payment", error: null });
    mocks.adminFrom.mockImplementation(() => tableMock(() => ({ data: { status: "processed", processed_entry_id: "entry-supplier-payment" }, error: null })));

    const { retryDocumentAccountingEventAction } = await import("@/app/(dashboard)/accounting/actions");
    await retryDocumentAccountingEventAction({}, form({
      event_id: "event-supplier-payment", source_type: "payment_supplier", source_id: "supplier-payment-a"
    }));

    expect(filters).toContainEqual(["payments", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
    expect(filters).toContainEqual(["payables", "dealer_id", "e6111111-1111-4111-8111-000000000001"]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/finance/payables/supplier-payment-a");
    expect(mocks.revalidatePath).not.toHaveBeenCalledWith("/finance/payables/payable-a");
  });
});
