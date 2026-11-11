import { describe, expect, it } from "vitest";
import { fetchAccountingReportData } from "@/lib/accounting-report-query";
import { toTrialBalanceCsv } from "@/lib/accounting-reports";

function fakeSupabase(calls: Array<[string, unknown]>) {
  const accounts = [
    { id: "cash", code: "1100", name: "Caja", type: "asset" },
    { id: "ap", code: "2100", name: "CxP", type: "liability" },
    { id: "tax", code: "2200", name: "ITBIS", type: "liability" },
    { id: "income", code: "4100", name: "Ingresos", type: "income" },
    { id: "expense", code: "5100", name: "Gasto", type: "expense" }
  ];
  const entries = [
    { id: "e1", entry_date: "2026-11-11", description: "Venta", status: "posted", source_type: "invoice_revenue" },
    { id: "e2", entry_date: "2026-11-10", description: "Gasto", status: "posted", source_type: "expense" }
  ];
  const lines = [
    { entry_id: "e1", account_id: "cash", debit: 1180, credit: 0, currency: "DOP" },
    { entry_id: "e1", account_id: "income", debit: 0, credit: 1000, currency: "DOP" },
    { entry_id: "e1", account_id: "tax", debit: 0, credit: 180, currency: "DOP" },
    { entry_id: "e2", account_id: "expense", debit: 800, credit: 0, currency: "DOP" },
    { entry_id: "e2", account_id: "cash", debit: 0, credit: 800, currency: "DOP" }
  ];

  function builder(rows: unknown[]) {
    const chain = {
      select: () => chain,
      eq: (column: string, value: unknown) => {
        calls.push([column, value]);
        return chain;
      },
      gte: (column: string, value: unknown) => {
        calls.push([`gte:${column}`, value]);
        return chain;
      },
      lte: (column: string, value: unknown) => {
        calls.push([`lte:${column}`, value]);
        return chain;
      },
      in: (column: string, value: unknown) => {
        calls.push([`in:${column}`, value]);
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
        Promise.resolve({ data: rows, error: null }).then(resolve)
    };
    return chain;
  }

  return {
    from(table: string) {
      if (table === "accounting_accounts") return builder(accounts);
      if (table === "journal_entries") return builder(entries);
      if (table === "journal_lines") return builder(lines);
      throw new Error(`tabla inesperada: ${table}`);
    }
  };
}

describe("accounting report query", () => {
  it("devuelve un balance cuadrado y activos = pasivos + patrimonio con resultado", async () => {
    const report = await fetchAccountingReportData(fakeSupabase([]) as never, "dealer-1", {});
    expect(report.trial.balanced).toBe(true);
    expect(report.income.netIncome).toBe(200);
    expect(report.balance.assets).toBe(380);
    expect(report.balance.liabilities).toBe(180);
    expect(report.balance.equity).toBe(200);
    expect(report.balance.balanced).toBe(true);
  });

  it("aplica fecha, origen y cuenta antes de limitar, y la exportación usa las mismas filas", async () => {
    const calls: Array<[string, unknown]> = [];
    const report = await fetchAccountingReportData(fakeSupabase(calls) as never, "dealer-1", {
      from: "2026-11-01",
      to: "2026-11-30",
      sourceType: "invoice_revenue",
      accountId: "cash"
    });

    expect(calls).toContainEqual(["dealer_id", "dealer-1"]);
    expect(calls).toContainEqual(["gte:entry_date", "2026-11-01"]);
    expect(calls).toContainEqual(["lte:entry_date", "2026-11-30"]);
    expect(calls).toContainEqual(["source_type", "invoice_revenue"]);
    expect(calls).toContainEqual(["account_id", "cash"]);

    const csv = toTrialBalanceCsv(
      report.trial.rows.map((row) => ({
        accountId: row.accountId,
        debit: Number(row.debitCents) / 100,
        credit: Number(row.creditCents) / 100,
        balance: Number(row.balanceCents) / 100
      })),
      report.accounts
    );
    expect(csv.split("\r\n")).toHaveLength(report.trial.rows.length + 1);
    expect(csv).toContain('"1100","Caja"');
  });
});
