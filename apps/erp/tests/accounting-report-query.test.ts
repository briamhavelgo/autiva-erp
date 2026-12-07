import { describe, expect, it } from "vitest";
import { fetchAccountingReportData } from "@/lib/accounting-report-query";
import { buildAccountingCashFlowStatement } from "@/lib/accounting-reports";

function fakeSupabase(tables: Record<string, Record<string, unknown>[]>) {
  type Builder = {
    select: () => Builder;
    eq: (column: string, value: unknown) => Builder;
    in: (column: string, values: unknown[]) => Builder;
    gte: (column: string, value: unknown) => Builder;
    lte: (column: string, value: unknown) => Builder;
    order: (...args: unknown[]) => Builder;
    limit: (value: number) => Builder;
    range: (first: number, last: number) => Builder;
    then: (
      resolve: (value: { data: Record<string, unknown>[]; error: null }) => unknown,
      reject?: (reason: unknown) => unknown
    ) => unknown;
  };
  return {
    from(table: string) {
      const filters: Array<(row: Record<string, unknown>) => boolean> = [];
      let start = 0;
      let end = 999;
      let maxRows = 2000;
      const builder: Builder = {
        select() { return builder; },
        eq(column, value) {
          filters.push((row) => row[column] === value);
          return builder;
        },
        in(column, values) {
          filters.push((row) => values.includes(row[column]));
          return builder;
        },
        gte(column, value) {
          filters.push((row) => String(row[column]) >= String(value));
          return builder;
        },
        lte(column, value) {
          filters.push((row) => String(row[column]) <= String(value));
          return builder;
        },
        order() { return builder; },
        limit(value) {
          maxRows = Number(value);
          return builder;
        },
        range(first, last) {
          start = Number(first);
          end = Number(last);
          return builder;
        },
        then(resolve, reject) {
          const selected = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
          const pageLimit = Math.min(maxRows, 1000);
          return Promise.resolve({ data: selected.slice(start, Math.min(end + 1, start + pageLimit)), error: null })
            .then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

describe("fetchAccountingReportData", () => {
  it("uses base-currency values and keeps complete statements when the trial balance is account-filtered", async () => {
    const supabase = fakeSupabase({
      accounting_accounts: [
        { id: "cash", dealer_id: "dealer-a", code: "1100", name: "Caja", type: "asset" },
        { id: "revenue", dealer_id: "dealer-a", code: "4100", name: "Ingresos", type: "income" }
      ],
      journal_entries: [
        { id: "entry-1", dealer_id: "dealer-a", entry_date: "2026-01-01", description: "Venta", status: "posted", source_type: "invoice" }
      ],
      journal_lines: [
        { entry_id: "entry-1", dealer_id: "dealer-a", account_id: "cash", debit: 10, credit: 0, base_debit: 400, base_credit: 0, currency: "USD" },
        { entry_id: "entry-1", dealer_id: "dealer-a", account_id: "revenue", debit: 0, credit: 10, base_debit: 0, base_credit: 400, currency: "USD" }
      ]
    });

    const report = await fetchAccountingReportData(
      supabase as never,
      "dealer-a",
      { accountId: "cash" }
    );

    expect(report.income.incomeTotal).toBe(400);
    expect(report.balance.assets).toBe(400);
    expect(report.trial.totalDebitCents).toBe(40000n);
    expect(report.trial.totalCreditCents).toBe(0n);
    expect(report.lines).toHaveLength(1);
    expect(report.lines[0]?.account_id).toBe("cash");
    expect(report.lines[0]).toMatchObject({ debit: 10, credit: 0, currency: "USD" });
    expect(buildAccountingCashFlowStatement(report.lines, report.entries, new Set(["cash"])).totalInflows).toBe(400);
  });

  it("paginates beyond the Data API row limit", async () => {
    const entries = Array.from({ length: 1001 }, (_, index) => ({
      id: `entry-${index}`,
      dealer_id: "dealer-a",
      entry_date: "2026-01-01",
      description: `Entry ${index}`,
      status: "posted",
      source_type: "synthetic"
    }));
    const journalLines = entries.map((entry) => ({
      entry_id: entry.id,
      dealer_id: "dealer-a",
      account_id: "cash",
      debit: 1,
      credit: 0,
      base_debit: 1,
      base_credit: 0,
      currency: "DOP"
    }));
    const supabase = fakeSupabase({
      accounting_accounts: [{ id: "cash", dealer_id: "dealer-a", code: "1100", name: "Caja", type: "asset" }],
      journal_entries: entries,
      journal_lines: journalLines
    });

    const report = await fetchAccountingReportData(supabase as never, "dealer-a", {});

    expect(report.entries).toHaveLength(1001);
    expect(report.trial.totalDebitCents).toBe(100100n);
  });
});
