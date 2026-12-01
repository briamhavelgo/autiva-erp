import { describe, expect, it } from "vitest";
import { buildAccountingReportXlsx } from "@/lib/accounting-report-xlsx";
import { buildIncomeStatement } from "@/lib/accounting-reports";

const accounts = [
  { id: "sales", code: "4101", name: "Ventas", type: "income" as const },
  { id: "cost", code: "5101", name: "Costo de venta", type: "expense" as const }
];
const lines = [
  { accountId: "sales", debit: "0", credit: "1000" },
  { accountId: "cost", debit: "600", credit: "0" }
];
const report = {
  accounts,
  income: buildIncomeStatement(accounts, lines),
  trial: { rows: [], totalDebitCents: 0n, totalCreditCents: 0n, balanced: true },
  balance: {
    assetRows: [], liabilityRows: [], equityRows: [],
    assets: 0, liabilities: 0, equity: 0, netIncome: 400, balanced: true
  }
};

describe("accounting report xlsx", () => {
  it("writes a valid sheet per statement with title, period, and numeric amounts", () => {
    const workbook = buildAccountingReportXlsx(report, "DOP", { from: "2026-01-01", to: "2026-01-31" });
    expect(workbook.SheetNames).toEqual([
      "Estado de resultados",
      "Situación financiera",
      "Balanza de comprobación",
      "Flujo de efectivo"
    ]);
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.A1.v).toBe("Estado de resultados (DOP)");
    expect(sheet.A2.v).toBe("Período: 2026-01-01 – 2026-01-31");
    expect(sheet.D4.t).toBe("n");
    expect(sheet.D4.v).toBe(1000);
    expect(workbook.SheetNames.every((name) => name.length <= 31 && !/[\\/?*:[\]]/.test(name))).toBe(true);
  });

  it("selects one statement, defaults invalid statements to all, and handles an empty period", () => {
    expect(buildAccountingReportXlsx(report, "DOP", { statement: "income" }).SheetNames).toHaveLength(1);
    const defaults = buildAccountingReportXlsx(report, "DOP", { statement: "invalid" });
    expect(defaults.SheetNames).toHaveLength(4);
    expect(defaults.Sheets[defaults.SheetNames[1]!]!.A2.v).toBe("Período: Todos");
  });

  it("uses the selected result structure without changing net income", () => {
    const simple = buildAccountingReportXlsx({
      ...report,
      income: buildIncomeStatement(accounts, lines, { structure: "simple" })
    }, "DOP", { statement: "income" });
    const detailed = buildAccountingReportXlsx(report, "DOP", { statement: "income" });
    const simpleSheet = simple.Sheets[simple.SheetNames[0]!]!;
    const detailedSheet = detailed.Sheets[detailed.SheetNames[0]!]!;
    expect(simpleSheet.D6.v).toBe(detailedSheet.D10.v);
  });
});
