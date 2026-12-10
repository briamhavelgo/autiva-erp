import { renderToBuffer } from "@react-pdf/renderer";
import { describe, expect, it } from "vitest";
import { AccountingStatementsPdf } from "@/lib/accounting-report-pdf";

describe("AccountingStatementsPdf", () => {
  it("renders the financial statements into a PDF document", async () => {
    const pdf = await renderToBuffer(
      <AccountingStatementsPdf
        currency="DOP"
        cashFlow={{ rows: [], totalInflows: 0, totalOutflows: 0, netCashFlow: 0 }}
        report={{
        accounts: [],
        entries: [],
        lines: [],
        trial: { rows: [], totalDebitCents: 0n, totalCreditCents: 0n, balanced: true },
        income: {
          structure: "detailed",
          rows: [],
          income: [],
          expenses: [],
          incomeTotal: 0,
          expenseTotal: 0,
          netIncome: 0
        },
        balance: {
          assetRows: [],
          liabilityRows: [],
          equityRows: [],
          assets: 0,
          liabilities: 0,
          equity: 0,
          netIncome: 0,
          balanced: true
        }
        }}
      />
    );

    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.byteLength).toBeGreaterThan(1000);
  });
});
