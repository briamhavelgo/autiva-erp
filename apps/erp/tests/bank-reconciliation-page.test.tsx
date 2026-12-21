import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActiveDealer: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  loadBankReconciliationData: vi.fn(),
  transactions: [] as unknown[],
  statementLines: [] as unknown[],
  clientProps: vi.fn()
}));

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/app/(dashboard)/accounting/bank-reconciliation/bank-reconciliation-client", () => ({
  BankReconciliationClient: (props: unknown) => {
    mocks.clientProps(props);
    return createElement("div");
  }
}));
vi.mock("@/lib/bank-reconciliation-data", () => ({
  loadBankReconciliationData: mocks.loadBankReconciliationData
}));
vi.mock("@/lib/read-paginated-rows", () => ({
  readPaginatedRows: async (query: (from: number, to: number) => Promise<{ data: unknown[] }>) =>
    (await query(0, 999)).data,
  splitIntoChunks: (values: unknown[]) => values.length ? [values] : []
}));

import BankReconciliationPage from "../src/app/(dashboard)/accounting/bank-reconciliation/page";

function query(data: unknown, count = 0) {
  const result = { data, count };
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => builder,
    gte: () => builder,
    lte: () => builder,
    order: () => builder,
    range: () => builder,
    limit: () => builder,
    not: () => builder,
    maybeSingle: async () => result,
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve)
  };
  return builder;
}

describe("BankReconciliationPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireActiveDealer.mockResolvedValue({
      profile: { dealer_id: "dealer-1", role: "finance" }
    });
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => query(
        table === "bank_accounts"
          ? [{ id: "account-1", name: "Banco", currency: "DOP", balance: 0, opening_balance_cents: 0 }]
          : table === "transactions"
            ? mocks.transactions
            : table === "bank_statement_lines"
              ? mocks.statementLines
              : [],
        table === "bank_statement_lines" ? 26 : 0
      )
    });
    mocks.transactions = [];
    mocks.statementLines = [];
    mocks.loadBankReconciliationData.mockResolvedValue({
      month: "2026-06",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [],
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    });
  });

  it("preserves all active filters in pagination links and passes the actual difference", async () => {
    const page = await BankReconciliationPage({
      searchParams: Promise.resolve({
        bank_account_id: "account-1",
        month: "2026-06",
        cutoff_date: "2026-06-12",
        days: "8",
        amount_tol: "1.25",
        ref: "1",
        page: "1"
      })
    });
    renderToStaticMarkup(page);

    const firstCall = mocks.clientProps.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) throw new Error("Expected the reconciliation client to be rendered");
    const props = firstCall[0] as {
      nextHref?: string;
      differenceCents?: number | null;
    };
    expect(props.nextHref).toBe(
      "/accounting/bank-reconciliation?bank_account_id=account-1&month=2026-06&cutoff_date=2026-06-12&days=8&amount_tol=1.25&ref=1&page=2"
    );
    expect(props.differenceCents).toBeNull();
    expect(renderToStaticMarkup(page)).not.toContain("Fecha de corte inválida");
  });

  it("normalizes an invalid cutoff to month end and announces it accessibly", async () => {
    const page = await BankReconciliationPage({
      searchParams: Promise.resolve({ bank_account_id: "account-1", month: "2026-06", cutoff_date: "2026-06-31" })
    });

    const html = renderToStaticMarkup(page);
    expect(html).toContain('role="status"');
    expect(html).toContain("Fecha de corte inválida");
    expect(html).toContain("2026-06-30");
    const firstCall = mocks.clientProps.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) throw new Error("Expected the reconciliation client to be rendered");
    expect(firstCall[0]).toMatchObject({ cutoffDate: "2026-06-30" });
  });

  it("keeps post-cutoff conflicts actionable without changing the cutoff summary", async () => {
    mocks.transactions = [
      { id: "before-cutoff", date: "2026-06-10", type: "income", amount: 10, record_status: "active" },
      { id: "after-cutoff", date: "2026-06-20", type: "expense", amount: 20, record_status: "active" }
    ];
    mocks.statementLines = [
      { id: "line-1", matched_transaction_id: "after-cutoff", status: "matched", posted_on: "2026-06-20", reference: null, import_id: "import-1" },
      { id: "line-2", matched_transaction_id: "after-cutoff", status: "matched", posted_on: "2026-06-20", reference: null, import_id: "import-2" }
    ];
    mocks.loadBankReconciliationData.mockResolvedValue({
      month: "2026-06",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [
        { id: "before-cutoff", date: "2026-06-10", createdAt: "", type: "income", amount: 10, recordStatus: "active" },
        { id: "after-cutoff", date: "2026-06-20", createdAt: "", type: "expense", amount: 20, recordStatus: "active" }
      ],
      statementLines: [
        { id: "line-1", postedOn: "2026-06-20", lineNo: 1, status: "matched", matchedTransactionId: "after-cutoff" },
        { id: "line-2", postedOn: "2026-06-20", lineNo: 2, status: "matched", matchedTransactionId: "after-cutoff" }
      ],
      bridgeMatches: [],
      reconciliation: null
    });

    const page = await BankReconciliationPage({
      searchParams: Promise.resolve({
        bank_account_id: "account-1",
        month: "2026-06",
        cutoff_date: "2026-06-12"
      })
    });
    renderToStaticMarkup(page);

    const firstCall = mocks.clientProps.mock.calls[0];
    expect(firstCall).toBeDefined();
    if (!firstCall) throw new Error("Expected the reconciliation client to be rendered");
    expect(firstCall[0]).toMatchObject({
      summary: { inTransit: 1, conflictCount: 0 },
      conflictGroups: [{ transactionId: "after-cutoff" }]
    });
  });
});
