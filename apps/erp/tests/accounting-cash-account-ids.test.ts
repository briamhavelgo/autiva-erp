import { describe, expect, it } from "vitest";
import { fetchCashAccountIds } from "@/lib/accounting-report-query";
import { buildAccountingCashFlowStatement } from "@/lib/accounting-reports";

type Row = Record<string, unknown>;

function fakeSupabase(tables: Record<string, Row[]>, failing?: string) {
  return {
    from(table: string) {
      const filters: Array<(row: Row) => boolean> = [];
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => { filters.push((row) => row[column] === value); return builder; },
        in: (column: string, values: unknown[]) => { filters.push((row) => values.includes(row[column])); return builder; },
        then: (resolve: (value: { data: Row[] | null; error: { message: string } | null }) => unknown) =>
          Promise.resolve(
            failing === table
              ? { data: null, error: { message: "boom" } }
              : { data: (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row))), error: null }
          ).then(resolve)
      };
      return builder;
    }
  };
}

describe("fetchCashAccountIds", () => {
  const tables = {
    accounting_posting_rules: [
      { dealer_id: "d1", role: "cash", account_id: "a-1101" },
      { dealer_id: "d1", role: "bank", account_id: "a-1102" },
      { dealer_id: "d1", role: "receivable", account_id: "a-1201" },
      { dealer_id: "d2", role: "cash", account_id: "a-otro" }
    ],
    bank_accounts: [
      { dealer_id: "d1", accounting_account_id: "a-1103" },
      { dealer_id: "d1", accounting_account_id: "a-1104" },
      { dealer_id: "d1", accounting_account_id: "a-1102" },
      { dealer_id: "d1", accounting_account_id: null },
      { dealer_id: "d2", accounting_account_id: "a-otro-banco" }
    ],
    cash_boxes: [
      { dealer_id: "d1", accounting_account_id: "a-1105" },
      { dealer_id: "d1", accounting_account_id: null }
    ]
  };

  it("une las cuentas de las reglas con las de cada banco y caja, sin repetir ni mezclar dealers", async () => {
    const ids = await fetchCashAccountIds(fakeSupabase(tables) as never, "d1");
    expect([...ids].sort()).toEqual(["a-1101", "a-1102", "a-1103", "a-1104", "a-1105"]);
  });

  it("falla con un mensaje claro si una consulta falla, en lugar de devolver un flujo incompleto", async () => {
    await expect(fetchCashAccountIds(fakeSupabase(tables, "bank_accounts") as never, "d1"))
      .rejects.toThrow("No se pudieron cargar las cuentas de efectivo: boom");
  });

  it("el flujo de efectivo incluye los movimientos de la cuenta ligada al banco, en moneda base", async () => {
    const ids = await fetchCashAccountIds(fakeSupabase(tables) as never, "d1");
    const entries = [{ id: "e1", source_type: "manual_transaction" }, { id: "e2", source_type: "manual_transaction" }];
    const lines = [
      // egreso de US$100 desde Banreservas · Dólares (cuenta ligada al banco, no a una regla), tasa 60
      { entry_id: "e1", account_id: "a-1104", debit: 0, credit: 100, base_debit: 0, base_credit: 6000 },
      { entry_id: "e1", account_id: "a-6101", debit: 100, credit: 0, base_debit: 6000, base_credit: 0 },
      // ingreso en la cuenta de una regla
      { entry_id: "e2", account_id: "a-1102", debit: 500, credit: 0, base_debit: 500, base_credit: 0 }
    ];
    const withLinked = buildAccountingCashFlowStatement(lines, entries, ids);
    expect(withLinked.totalInflows).toBe(500);
    expect(withLinked.totalOutflows).toBe(6000);
    expect(withLinked.netCashFlow).toBe(-5500);
    const rulesOnly = buildAccountingCashFlowStatement(lines, entries, new Set(["a-1101", "a-1102"]));
    expect(rulesOnly.totalOutflows).toBe(0);
  });

  it("compensa las patas de transferencias entre cuentas de efectivo y conserva contrapartes externas y diferencias en moneda base", () => {
    const entries = [
      { id: "internal", source_type: "transaction_transfer" },
      { id: "external-income", source_type: "manual_transaction" },
      { id: "external-expense", source_type: "manual_transaction" },
      { id: "transfer-difference", source_type: "transaction_transfer" }
    ];
    const lines = [
      { entry_id: "internal", account_id: "a-1102", debit: 100, credit: 0, base_debit: 60, base_credit: 0 },
      { entry_id: "internal", account_id: "a-1104", debit: 0, credit: 100, base_debit: 0, base_credit: 60 },
      { entry_id: "external-income", account_id: "a-1102", debit: 10, credit: 0, base_debit: 6, base_credit: 0 },
      { entry_id: "external-expense", account_id: "a-1104", debit: 0, credit: 7, base_debit: 0, base_credit: 4.2 },
      { entry_id: "transfer-difference", account_id: "a-1102", debit: 100, credit: 0, base_debit: 65, base_credit: 0 },
      { entry_id: "transfer-difference", account_id: "a-1104", debit: 0, credit: 100, base_debit: 0, base_credit: 60 }
    ];

    const cashFlow = buildAccountingCashFlowStatement(lines, entries, new Set(["a-1102", "a-1104"]));

    expect(cashFlow.totalInflows).toBe(11);
    expect(cashFlow.totalOutflows).toBe(4.2);
    expect(cashFlow.netCashFlow).toBe(6.8);
  });

  it.each(["petty_cash_replenishment", "petty_cash_replenishment:reversal"])(
    "excluye %s del consolidado, pero conserva el movimiento de una sola cuenta",
    (source_type) => {
      const entries = [{ id: "petty-cash", source_type }];
      const lines = [
        { entry_id: "petty-cash", account_id: "cash", debit: 1000, credit: 0 },
        { entry_id: "petty-cash", account_id: "bank", debit: 0, credit: 1000 }
      ];
      expect(buildAccountingCashFlowStatement(lines, entries, new Set(["cash", "bank"])))
        .toMatchObject({ totalInflows: 0, totalOutflows: 0, netCashFlow: 0 });
      expect(buildAccountingCashFlowStatement(lines, entries, new Set(["cash"])))
        .toMatchObject({ totalInflows: 1000, totalOutflows: 0 });
      expect(buildAccountingCashFlowStatement(lines, entries, new Set(["bank"])))
        .toMatchObject({ totalInflows: 0, totalOutflows: 1000 });
    }
  );
});
