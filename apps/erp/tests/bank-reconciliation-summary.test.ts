import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));

import { loadBankReconciliationData } from "@/lib/bank-reconciliation-data";
import {
  buildBankReconciliationSummary,
  type BankReconciliationSummaryInput
} from "@/lib/bank-reconciliation-summary";

function fixture(): BankReconciliationSummaryInput {
  return {
    month: "2026-11",
    account: { id: "account-1", currency: "DOP", openingBalanceCents: 10_000 },
    transactions: [
      { id: "before", date: "2026-10-31", createdAt: "2026-10-31T10:00:00Z", type: "income", amount: 10, recordStatus: "active" },
      { id: "income", date: "2026-11-02", createdAt: "2026-11-02T10:00:00Z", type: "income", amount: 20.01, recordStatus: "active" },
      { id: "expense", date: "2026-11-15", createdAt: "2026-11-15T10:00:00Z", type: "expense", amount: 5, recordStatus: "active" },
      { id: "after", date: "2026-11-16", createdAt: "2026-11-16T10:00:00Z", type: "income", amount: 100, recordStatus: "active" },
      { id: "voided", date: "2026-11-04", createdAt: "2026-11-04T10:00:00Z", type: "income", amount: 999, recordStatus: "voided" }
    ],
    statementLines: [],
    bridgeMatches: [],
    reconciliation: null
  };
}

describe("buildBankReconciliationSummary", () => {
  it("calculates the inclusive intra-month cutoff from opening balance and active month movements", () => {
    const result = buildBankReconciliationSummary(fixture(), "2026-11-15");

    expect(result.bookBalanceCents).toBe(12_501);
    expect(result.monthlyTransactions.map(({ id }) => id)).toEqual(["income", "expense"]);
    expect(result.cutoffDate).toBe("2026-11-15");
  });

  it("totals the in-transit amount for the month and for prior months separately", () => {
    const input = fixture();
    input.transactions.push(
      { id: "prior-transit", date: "2026-10-20", createdAt: "2026-10-20T10:00:00Z", type: "expense", amount: 4, recordStatus: "active" },
      { id: "prior-matched", date: "2026-10-21", createdAt: "2026-10-21T10:00:00Z", type: "income", amount: 7, recordStatus: "active" }
    );
    input.statementLines = [
      { id: "match-1", postedOn: "2026-10-21", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "prior-matched" }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.inTransitCents).toBe(1_501);
    // priorInTransit incluye «before» (10.00 sin vínculo) y «prior-transit» (4.00): 1000 - 400
    expect(result.priorInTransitCents).toBe(600);
  });

  it("includes older pending checks without treating other expenses as checks", () => {
    const input = fixture();
    input.transactions.push({
      id: "check", date: "2026-10-15", createdAt: "2026-10-15T12:00:00Z",
      type: "expense", amount: 7, recordStatus: "active", documentKind: "check"
    }, {
      id: "bank-credit", date: "2026-11-12", createdAt: "2026-11-12T12:00:00Z",
      type: "income", amount: 12, recordStatus: "active", documentKind: "bank_credit"
    });

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.depositsInTransitCents).toBe(3001);
    expect(result.outstandingChecksCents).toBe(700);
  });

  it("uses the end of month cutoff and excludes voided and pre-month movements from detail", () => {
    const result = buildBankReconciliationSummary(fixture(), "2026-11-30");

    expect(result.bookBalanceCents).toBe(22_501);
    expect(result.monthlyTransactions.map(({ id }) => id)).toEqual(["income", "expense", "after"]);
    expect(result.openingBalanceCents).toBe(11_000);
  });

  it("lists prior active transactions still in transit separately, excluding reconciled and conflicted matches", () => {
    const input = fixture();
    input.transactions.push(
      { id: "prior-transit", date: "2026-10-20", createdAt: "2026-10-20T10:00:00Z", type: "expense", amount: 4, recordStatus: "active" },
      { id: "prior-matched", date: "2026-10-21", createdAt: "2026-10-21T10:00:00Z", type: "income", amount: 7, recordStatus: "active" },
      { id: "prior-conflict", date: "2026-10-22", createdAt: "2026-10-22T10:00:00Z", type: "income", amount: 8, recordStatus: "active" }
    );
    input.statementLines = [
      { id: "before-match", postedOn: "2026-10-31", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "before" },
      { id: "match-1", postedOn: "2026-10-21", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "prior-matched" },
      { id: "conflict-1", postedOn: "2026-10-22", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "prior-conflict" },
      { id: "conflict-2", postedOn: "2026-11-01", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "prior-conflict" }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-30");

    expect(result.priorInTransit.map(({ id }) => id)).toEqual(["prior-transit"]);
    expect(result.counts.conflictCount).toBe(0);
  });

  it("preserves conflicts and reconciled classifications without arbitrarily choosing multiple matches", () => {
    const input = fixture();
    input.statementLines = [
      { id: "a", postedOn: "2026-11-02", lineNo: 1, balanceCents: null, status: "matched", matchedTransactionId: "income" },
      { id: "b", postedOn: "2026-11-03", lineNo: 2, balanceCents: null, status: "matched", matchedTransactionId: "income" },
      { id: "c", postedOn: "2026-11-04", lineNo: 3, balanceCents: null, status: "matched", matchedTransactionId: "expense" }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-30");

    expect(result.classifications.get("income")).toBe("en conflicto");
    expect(result.classifications.get("expense")).toBe("conciliada");
    expect(result.counts).toEqual({ reconciledCount: 1, inTransit: 1, conflictCount: 1 });
  });

  it.each(["direct", "bridge"] as const)("uses the inclusive posting-date cutoff for %s matches", (linkType) => {
    const input = fixture();
    const withdrawal = {
      id: "prior-withdrawal", date: "2026-10-31", createdAt: "2026-10-31T12:00:00Z",
      type: "expense", amount: 100, recordStatus: "active"
    };
    input.transactions = [withdrawal];
    input.statementLines = [{
      id: "later-line", postedOn: "2026-11-20", lineNo: 1, balanceCents: null, status: "matched",
      matchedTransactionId: linkType === "direct" ? withdrawal.id : null
    }];
    if (linkType === "bridge") input.bridgeMatches = [{ transactionId: withdrawal.id, postedOn: "2026-11-20" }];

    const beforePosting = buildBankReconciliationSummary(input, "2026-11-15");
    const onPosting = buildBankReconciliationSummary(input, "2026-11-20");

    expect(beforePosting.classifications.get(withdrawal.id)).toBe("sin vínculo");
    expect(beforePosting.priorInTransit).toEqual([withdrawal]);
    expect(onPosting.classifications.get(withdrawal.id)).toBe("conciliada");
    expect(onPosting.priorInTransit).toEqual([]);
    expect(beforePosting.bookBalanceCents).toBe(0);
    expect(onPosting.bookBalanceCents).toBe(beforePosting.bookBalanceCents);
  });

  it("returns stable movement and prior-transit ordering", () => {
    const input = fixture();
    input.transactions.push(
      { id: "same-z", date: "2026-11-02", createdAt: "2026-11-02T10:00:00Z", type: "income", amount: 1, recordStatus: "active" },
      { id: "same-a", date: "2026-11-02", createdAt: "2026-11-02T10:00:00Z", type: "income", amount: 1, recordStatus: "active" }
    );

    const result = buildBankReconciliationSummary(input, "2026-11-30");

    expect(result.monthlyTransactions.map(({ id }) => id)).toEqual(["income", "same-a", "same-z", "expense", "after"]);
  });

  it("uses an exact saved statement balance, otherwise the latest available balance up to the cutoff", () => {
    const input = fixture();
    input.reconciliation = { cutoffDate: "2026-11-15", statementBalanceCents: 13_000 };
    input.statementLines = [
      { id: "old", postedOn: "2026-11-10", lineNo: 1, balanceCents: 12_000, status: "unmatched", matchedTransactionId: null },
      { id: "late", postedOn: "2026-11-20", lineNo: 1, balanceCents: 99_000, status: "unmatched", matchedTransactionId: null }
    ];
    expect(buildBankReconciliationSummary(input, "2026-11-15").statementBalanceCents).toBe(13_000);
    expect(buildBankReconciliationSummary(input, "2026-11-16").statementBalanceCents).toBe(12_000);
  });

  it("prefers the balance from the latest imported overlapping statement before comparing line number", () => {
    const input = fixture();
    input.statementLines = [
      {
        id: "old-import-line", postedOn: "2026-11-15", lineNo: 999, balanceCents: 11_100,
        status: "unmatched", matchedTransactionId: null, importedAt: "2026-11-15T09:00:00Z"
      },
      {
        id: "new-import-line", postedOn: "2026-11-15", lineNo: 1, balanceCents: 22_200,
        status: "unmatched", matchedTransactionId: null, importedAt: "2026-11-15T10:00:00Z"
      }
    ];

    expect(buildBankReconciliationSummary(input, "2026-11-15").statementBalanceCents).toBe(22_200);
  });

  it("uses the balance from the latest discarded line without classifying its transaction as matched", () => {
    const input = fixture();
    input.statementLines = [
      {
        id: "eligible", postedOn: "2026-11-10", lineNo: 1, balanceCents: 12_000,
        status: "matched", matchedTransactionId: "income"
      },
      {
        id: "discarded", postedOn: "2026-11-15", lineNo: 1, balanceCents: 13_000,
        status: "discarded", matchedTransactionId: "expense"
      }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.statementBalanceCents).toBe(13_000);
    expect(result.classifications.get("expense")).toBe("sin vínculo");
  });

  it("uses the latest eligible prior balance when a later statement line was reversed without changing classification", () => {
    const input = fixture();
    input.statementLines = [
      {
        id: "eligible", postedOn: "2026-11-10", lineNo: 1, balanceCents: 12_000,
        status: "matched", matchedTransactionId: "income"
      },
      {
        id: "reversed", postedOn: "2026-11-15", lineNo: 1, balanceCents: 13_000,
        status: "reversed", matchedTransactionId: "income"
      }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.statementBalanceCents).toBe(12_000);
    expect(result.classifications.get("income")).toBe("conciliada");
  });

  it("returns no statement balance when every balance line in range is reversed", () => {
    const input = fixture();
    input.statementLines = [
      {
        id: "reversed", postedOn: "2026-11-15", lineNo: 1, balanceCents: 13_000,
        status: "reversed", matchedTransactionId: null
      }
    ];

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.statementBalanceCents).toBeNull();
    expect(result.differenceCents).toBeNull();
  });

  it("returns no statement balance or difference when no eligible balance exists", () => {
    const input = fixture();
    input.statementLines = [{ id: "no-balance", postedOn: "2026-11-15", lineNo: 1, balanceCents: null, status: "unmatched", matchedTransactionId: null }];

    const result = buildBankReconciliationSummary(input, "2026-11-15");

    expect(result.statementBalanceCents).toBeNull();
    expect(result.differenceCents).toBeNull();
  });

  it("computes the signed difference as statement balance less book balance", () => {
    const input = fixture();
    input.statementLines = [{ id: "balance", postedOn: "2026-11-15", lineNo: 1, balanceCents: 10_000, status: "unmatched", matchedTransactionId: null }];
    expect(buildBankReconciliationSummary(input, "2026-11-15").differenceCents).toBe(-2_501);
  });

  it("rejects an invalid or out-of-month cutoff", () => {
    expect(() => buildBankReconciliationSummary(fixture(), "2026-11-31")).toThrow("Fecha inválida");
    expect(() => buildBankReconciliationSummary(fixture(), "2026-12-01")).toThrow("La fecha de corte debe pertenecer al mes");
  });
});

function mockSupabase(tables: Record<string, { rows?: unknown[]; single?: unknown; error?: { message: string } }>) {
  const ranges: Record<string, number> = {};
  const filters: Record<string, unknown[][]> = {};
  const queries: Record<string, unknown[][][]> = {};
  return {
    ranges,
    filters,
    queries,
    from(table: string) {
      const result = tables[table] ?? { rows: [] };
      const queryFilters: unknown[][] = [];
      filters[table] ??= [];
      queries[table] ??= [];
      queries[table].push(queryFilters);
      const query: Record<string, unknown> = {};
      for (const method of ["select", "eq", "gte", "lte", "in", "not", "order"]) {
        query[method] = (...args: unknown[]) => {
          queryFilters.push([method, ...args]);
          filters[table]!.push([method, ...args]);
          return query;
        };
      }
      query.range = async (from: number, to: number) => {
        ranges[table] = (ranges[table] ?? 0) + 1;
        const rows = (result.rows ?? []).filter((row) =>
          queryFilters.filter((filter) => filter[0] === "eq").every(([, column, value]) =>
            !Object.prototype.hasOwnProperty.call(row, column as PropertyKey)
            || (row as Record<string, unknown>)[column as string] === value
          )
          && queryFilters.filter(([method, column]) => method === "in" && (column === "id" || column === "transaction_id"))
            .every(([, column, ids]) => (ids as unknown[]).includes((row as Record<string, unknown>)[column as string]))
        );
        return { data: rows.slice(from, to + 1), error: result.error ?? null };
      };
      query.maybeSingle = async () => ({ data: result.single ?? null, error: result.error ?? null });
      query.then = (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) =>
        Promise.resolve({ data: result.rows ?? [], error: result.error ?? null }).then(resolve, reject);
      return query;
    }
  };
}

describe("loadBankReconciliationData", () => {
  beforeEach(() => mocks.createSupabaseServerClient.mockReset());

  it("loads account-scoped inputs and propagates query failures instead of returning partial data", async () => {
    const supabase = mockSupabase({
      bank_accounts: { single: { id: "account-1", currency: "DOP", opening_balance_cents: 0 } },
      transactions: { error: { message: "query failed" } }
    });
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);

    await expect(loadBankReconciliationData({
      dealerId: "dealer-1",
      bankAccountId: "account-1",
      month: "2026-11"
    })).rejects.toThrow("query failed");
  });

  it("reads every transaction page and returns normalized account and reconciliation data", async () => {
    const transactions = Array.from({ length: 1001 }, (_, index) => ({
      id: `tx-${index}`,
      date: "2026-11-01",
      created_at: "2026-11-01T00:00:00Z",
      type: "income",
      amount: 1,
      record_status: "active",
      note: null,
      counterparty: null
    }));
    const supabase = mockSupabase({
      bank_accounts: { single: { id: "account-1", currency: "DOP", opening_balance_cents: 450 } },
      transactions: { rows: transactions },
      bank_statement_line_matches: { rows: transactions.map(({ id }) => ({ transaction_id: id, statement_line_id: id })) },
      bank_statement_lines: { rows: transactions.map(({ id }) => ({ id, posted_on: "2026-11-01", status: "matched" })) },
      bank_reconciliations: { single: { cutoff_date: "2026-11-30", statement_balance_cents: 1234 } }
    });
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);

    const result = await loadBankReconciliationData({
      dealerId: "dealer-1",
      bankAccountId: "account-1",
      month: "2026-11"
    });

    expect(supabase.ranges.transactions).toBe(2);
    expect(supabase.ranges.bank_statement_line_matches).toBe(3);
    expect(supabase.filters.transactions).toContainEqual(["eq", "dealer_id", "dealer-1"]);
    expect(supabase.filters.transactions).toContainEqual(["eq", "bank_account_id", "account-1"]);
    expect(result.transactions).toHaveLength(1001);
    expect(result.bridgeMatches).toHaveLength(1001);
    expect(result.account).toEqual({ id: "account-1", currency: "DOP", openingBalanceCents: 450 });
    expect(result.reconciliation).toEqual({ cutoffDate: "2026-11-30", statementBalanceCents: 1234 });
  });

  it("rejects a row-limit overflow instead of returning a partial source", async () => {
    const transactions = Array.from({ length: 100_001 }, (_, index) => ({
      id: `tx-${index}`,
      date: "2026-11-01",
      created_at: "2026-11-01T00:00:00Z",
      type: "income",
      amount: 1,
      record_status: "active",
      note: null,
      counterparty: null
    }));
    mocks.createSupabaseServerClient.mockResolvedValue(mockSupabase({
      bank_accounts: { single: { id: "account-1", currency: "DOP", opening_balance_cents: 0 } },
      transactions: { rows: transactions }
    }));

    await expect(loadBankReconciliationData({
      dealerId: "dealer-1",
      bankAccountId: "account-1",
      month: "2026-11"
    })).rejects.toThrow("La consulta supera el máximo de 100000 filas.");
  });

  it("scopes globally matched statement lines to the selected bank account", async () => {
    const supabase = mockSupabase({
      bank_accounts: { single: { id: "account-1", currency: "DOP", opening_balance_cents: 0 } },
      transactions: { rows: [{
        id: "tx-1", date: "2026-11-01", created_at: "2026-11-01T00:00:00Z",
        type: "income", amount: 1, record_status: "active", note: null, counterparty: null
      }] },
      bank_statement_lines: { rows: [
        {
          id: "line-account-1", bank_account_id: "account-1", posted_on: "2026-11-02", line_no: 1,
          balance_cents: 110, status: "matched", matched_transaction_id: "tx-1",
          bank_statement_imports: { imported_at: "2026-11-02T10:00:00Z" }
        },
        {
          id: "line-account-2", bank_account_id: "account-2", posted_on: "2026-11-02", line_no: 1,
          balance_cents: 220, status: "matched", matched_transaction_id: "tx-1",
          bank_statement_imports: { imported_at: "2026-11-02T11:00:00Z" }
        }
      ] }
    });
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);

    const result = await loadBankReconciliationData({ dealerId: "dealer-1", bankAccountId: "account-1", month: "2026-11" });

    expect(supabase.queries.bank_statement_lines?.some((query) =>
      query.some((filter) => filter[0] === "in" && filter[1] === "matched_transaction_id")
      && query.some((filter) => filter[0] === "eq" && filter[1] === "bank_account_id" && filter[2] === "account-1")
    )).toBe(true);
    expect(result.statementLines.map(({ id, importedAt }) => [id, importedAt])).toEqual([
      ["line-account-1", "2026-11-02T10:00:00Z"]
    ]);
  });

  it("orders duplicate bridge transaction IDs by their unique primary key for complete pagination", async () => {
    const transactions = [{
      id: "tx-1", date: "2026-11-01", created_at: "2026-11-01T00:00:00Z",
      type: "income", amount: 1, record_status: "active", note: null, counterparty: null
    }];
    const supabase = mockSupabase({
      bank_accounts: { single: { id: "account-1", currency: "DOP", opening_balance_cents: 0 } },
      transactions: { rows: transactions },
      bank_statement_line_matches: {
        rows: Array.from({ length: 1001 }, (_, index) => ({
          id: `match-${index}`, transaction_id: "tx-1", statement_line_id: `line-${index}`
        }))
      },
      bank_statement_lines: { rows: [
        { id: "line-0", bank_account_id: "account-1", posted_on: "2026-11-20", status: "matched" },
        { id: "line-1", bank_account_id: "account-2", posted_on: "2026-11-01", status: "matched" },
        { id: "line-1000", bank_account_id: "account-1", posted_on: "2026-11-01", status: "reversed" }
      ] }
    });
    mocks.createSupabaseServerClient.mockResolvedValue(supabase);

    const result = await loadBankReconciliationData({
      dealerId: "dealer-1", bankAccountId: "account-1", month: "2026-11"
    });

    expect(supabase.ranges.bank_statement_line_matches).toBe(2);
    expect(supabase.ranges.bank_statement_line_matches).toBe(2);
    expect(result.bridgeMatches).toEqual([{ transactionId: "tx-1", postedOn: "2026-11-20" }]);
    expect(buildBankReconciliationSummary(result, "2026-11-15").counts.reconciledCount).toBe(0);
    expect(buildBankReconciliationSummary(result, "2026-11-20").counts.reconciledCount).toBe(1);
    expect(supabase.queries.bank_statement_line_matches?.some((query) =>
      query.some((filter) => filter[0] === "order" && filter[1] === "transaction_id")
      && query.some((filter) => filter[0] === "order" && filter[1] === "id")
    )).toBe(true);
  });
});
