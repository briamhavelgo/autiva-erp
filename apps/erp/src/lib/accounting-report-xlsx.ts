import * as XLSX from "xlsx";
import {
  parseAccountingStatement,
  type AccountingStatement
} from "@/lib/accounting-reports";
import type { AccountingReportData } from "@/lib/accounting-report-query";
import type { CashFlowStatement } from "@/lib/bank-reconciliation";

const titles: Record<Exclude<AccountingStatement, "all">, string> = {
  income: "Estado de resultados",
  balance: "Situación financiera",
  trial_balance: "Balanza de comprobación",
  cash_flow: "Flujo de efectivo"
};

export function buildAccountingReportXlsx(
  report: Pick<AccountingReportData, "accounts" | "income" | "trial" | "balance">,
  currency = "DOP",
  options: {
    statement?: string | null;
    from?: string;
    to?: string;
    cashFlow?: CashFlowStatement;
  } = {}
): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const statement = parseAccountingStatement(options.statement);
  const period = options.from || options.to
    ? `${options.from || "Inicio"} – ${options.to || "Actualidad"}`
    : "Todos";
  const accountsById = new Map(report.accounts.map((account) => [account.id, account]));
  // Hojas en orden fijo: resultados, balance, balanza, flujo (mismo orden que el CSV).
  const sheets: Array<[Exclude<AccountingStatement, "all">, Array<Array<string | number>>]> = [
    ["income", [
      [titles.income + ` (${currency})`],
      [`Período: ${period}`],
      ["Concepto", "Código", "Cuenta", "Monto"],
      ...report.income.rows.map((row) => [row.label, "", "", row.amount])
    ]],
    ["balance", [
      [titles.balance + ` (${currency})`],
      [`Período: ${period}`],
      ["Tipo", "Código", "Cuenta", "Saldo"],
      ...report.balance.assetRows.map((row) => ["Activo", row.account.code, row.account.name, row.balance]),
      ...report.balance.liabilityRows.map((row) => ["Pasivo", row.account.code, row.account.name, row.balance]),
      ...report.balance.equityRows.map((row) => ["Patrimonio", row.account.code, row.account.name, row.balance]),
      ["Total", "", "Activos", report.balance.assets],
      ["Total", "", "Pasivos", report.balance.liabilities],
      ["Total", "", "Patrimonio + resultado", report.balance.equity]
    ]],
    ["trial_balance", [
      [titles.trial_balance + ` (${currency})`],
      [`Período: ${period}`],
      ["Código", "Cuenta", "Débito", "Crédito", "Saldo"],
      ...report.trial.rows.map((row) => {
        const account = accountsById.get(row.accountId);
        return [
          account?.code ?? row.accountId,
          account?.name ?? "",
          Number(row.debitCents) / 100,
          Number(row.creditCents) / 100,
          Number(row.balanceCents) / 100
        ];
      }),
      ["Totales", "", Number(report.trial.totalDebitCents) / 100, Number(report.trial.totalCreditCents) / 100, report.trial.balanced ? "OK" : "Diferencia"]
    ]],
    ["cash_flow", [
      [titles.cash_flow + ` (${currency})`],
      [`Período: ${period}`],
      ["Categoría", "Entradas", "Salidas", "Flujo neto"],
      ...(options.cashFlow?.rows ?? []).map((row) => [row.category, row.inflows, row.outflows, row.net]),
      ["Total flujo neto", "", "", options.cashFlow?.netCashFlow ?? 0]
    ]]
  ];
  for (const [key, rows] of sheets) {
    if (statement !== "all" && statement !== key) continue;
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), titles[key].slice(0, 31));
  }
  return workbook;
}
