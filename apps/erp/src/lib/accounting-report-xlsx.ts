import * as XLSX from "xlsx";
import {
  compareMetric,
  parseAccountingStatement,
  type AccountingStatement,
  type BalanceSheetRow
} from "@/lib/accounting-reports";
import type { AccountingReportData } from "@/lib/accounting-report-query";
import type { CashFlowStatement } from "@/lib/bank-reconciliation";

const titles: Record<Exclude<AccountingStatement, "all">, string> = {
  income: "Estado de resultados",
  balance: "Situación financiera",
  trial_balance: "Balanza de comprobación",
  cash_flow: "Flujo de efectivo",
  equity_changes: "Variación de capital"
};

function styleNumericSheet(sheet: XLSX.WorkSheet, numericColIndexes: number[], colWidths: number[]) {
  sheet["!cols"] = colWidths.map((wch) => ({ wch }));
  const ref = sheet["!ref"];
  if (!ref) return;
  const range = XLSX.utils.decode_range(ref);
  for (let row = range.s.r; row <= range.e.r; row++) {
    for (const col of numericColIndexes) {
      const addr = XLSX.utils.encode_cell({ r: row, c: col });
      const cell = sheet[addr];
      if (cell && cell.t === "n") {
        cell.z = "#,##0.00";
      }
    }
  }
}

export function buildAccountingReportXlsx(
  report: Pick<AccountingReportData, "accounts" | "income" | "trial" | "balance"> & Partial<Pick<AccountingReportData, "dealerHeader" | "equityChanges" | "comparison">>,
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
  const dealerRows: Array<Array<string | number>> = report.dealerHeader
    ? [
        [report.dealerHeader.name],
        ...(report.dealerHeader.rnc ? [[`RNC: ${report.dealerHeader.rnc}`]] : []),
        [`Emitido: ${new Date().toLocaleString("es-DO")}`]
      ]
    : [];
  const accountsById = new Map(report.accounts.map((account) => [account.id, account]));
  const comparison = report.comparison;
  const compIncomeByLabel = new Map((comparison?.income.rows ?? []).map((row) => [row.label, row.amount]));
  const compIncomeAccount = new Map(
    [...(comparison?.income.income ?? []), ...(comparison?.income.expenses ?? [])].map((row) => [row.account.id, row.amount])
  );
  const compBalanceMap = new Map(
    [
      ...(comparison?.balance.assetRows ?? []),
      ...(comparison?.balance.liabilityRows ?? []),
      ...(comparison?.balance.equityRows ?? [])
    ].map((row) => [row.account.id, row.balance])
  );

  const currentAssets = report.balance.currentAssets ?? report.balance.assetRows;
  const nonCurrentAssets = report.balance.nonCurrentAssets ?? [];
  const currentLiabilities = report.balance.currentLiabilities ?? report.balance.liabilityRows;
  const nonCurrentLiabilities = report.balance.nonCurrentLiabilities ?? [];
  const orderRows = report.balance.orderRows ?? [];

  const mapBalanceRow = (kind: string, row: BalanceSheetRow): Array<string | number> => {
    if (!comparison) return [kind, row.account.code, row.account.name, row.balance];
    const cmp = compareMetric(row.balance, compBalanceMap.get(row.account.id) ?? 0);
    return [kind, row.account.code, row.account.name, row.balance, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
  };

  const incomeRows: Array<Array<string | number>> = [
    ...dealerRows,
    [`${titles.income} (${currency})`],
    [`Período: ${period}${comparison ? ` · Comparativo: ${comparison.periodLabel}` : ""}`],
    comparison
      ? ["Concepto", "Código", "Cuenta", "Monto", `Comparativo (${comparison.periodLabel})`, "Variación", "Var. %"]
      : ["Concepto", "Código", "Cuenta", "Monto"],
    ...report.income.rows.map((row) => {
      if (!comparison) return [row.label, "", "", row.amount];
      const cmp = compareMetric(row.amount, compIncomeByLabel.get(row.label) ?? 0);
      return [row.label, "", "", row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
    }),
    ...(report.income.structure === "detailed"
      ? [
          ...report.income.income.map((row) => {
            if (!comparison) return ["Ingreso", row.account.code, row.account.name, row.amount];
            const cmp = compareMetric(row.amount, compIncomeAccount.get(row.account.id) ?? 0);
            return ["Ingreso", row.account.code, row.account.name, row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
          }),
          ...report.income.expenses.map((row) => {
            if (!comparison) return ["Costo/Gasto", row.account.code, row.account.name, row.amount];
            const cmp = compareMetric(row.amount, compIncomeAccount.get(row.account.id) ?? 0);
            return ["Costo/Gasto", row.account.code, row.account.name, row.amount, cmp.previous, cmp.delta, cmp.deltaPct ?? "N/A"];
          })
        ]
      : [])
  ];

  const balanceRows: Array<Array<string | number>> = [
    ...dealerRows,
    [`${titles.balance} (${currency})`],
    [`Período: ${period}${comparison ? ` · Comparativo: ${comparison.periodLabel}` : ""}`],
    comparison
      ? ["Tipo", "Código", "Cuenta", "Saldo", `Comparativo (${comparison.periodLabel})`, "Variación", "Var. %"]
      : ["Tipo", "Código", "Cuenta", "Saldo"],
    ...currentAssets.map((row) => mapBalanceRow("Activo corriente", row)),
    ...nonCurrentAssets.map((row) => mapBalanceRow("Activo no corriente", row)),
    ...currentLiabilities.map((row) => mapBalanceRow("Pasivo corriente", row)),
    ...nonCurrentLiabilities.map((row) => mapBalanceRow("Pasivo no corriente", row)),
    ...report.balance.equityRows.map((row) => mapBalanceRow("Patrimonio", row)),
    ...orderRows.map((row) => ["De orden", row.account.code, row.account.name, row.balance]),
    ["Total", "", "Activos", report.balance.assets],
    ["Total", "", "Pasivos", report.balance.liabilities],
    ["Total", "", "Patrimonio + resultado", report.balance.equity],
    ...(orderRows.length > 0 ? [["Total", "", "Cuentas de orden", report.balance.orderTotal ?? 0]] : []),
    ["Balanceado", "", "", report.balance.balanced ? "Sí" : "No"]
  ];

  const trialRows: Array<Array<string | number>> = [
    ...dealerRows,
    [`${titles.trial_balance} (${currency})`],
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
  ];

  const cashFlowRows: Array<Array<string | number>> = [
    ...dealerRows,
    [`${titles.cash_flow} (${currency})`],
    [`Período: ${period}`],
    ["Categoría", "Entradas", "Salidas", "Flujo neto"],
    ...(options.cashFlow?.rows ?? []).map((row) => [row.category, row.inflows, row.outflows, row.net]),
    ["Total flujo neto", "", "", options.cashFlow?.netCashFlow ?? 0]
  ];

  const sheets: Array<{ key: Exclude<AccountingStatement, "all">; rows: Array<Array<string | number>>; numCols: number[]; widths: number[] }> = [
    { key: "income", rows: incomeRows, numCols: comparison ? [3, 4, 5, 6] : [3], widths: comparison ? [24, 14, 34, 16, 16, 16, 12] : [26, 14, 36, 18] },
    { key: "balance", rows: balanceRows, numCols: comparison ? [3, 4, 5, 6] : [3], widths: comparison ? [20, 14, 34, 16, 16, 16, 12] : [20, 14, 36, 18] },
    { key: "trial_balance", rows: trialRows, numCols: [2, 3, 4], widths: [16, 38, 16, 16, 16] },
    { key: "cash_flow", rows: cashFlowRows, numCols: [1, 2, 3], widths: [34, 16, 16, 16] }
  ];

  if (report.equityChanges) {
    sheets.push({
      key: "equity_changes",
      rows: [
        ...dealerRows,
        [`${titles.equity_changes} (${currency})`],
        [`Período: ${period}`],
        ["Concepto", "Código", "Cuenta", "Monto"],
        ["Patrimonio inicial", "", "", report.equityChanges.openingEquity],
        ["Resultado neto del período", "", "", report.equityChanges.netIncome],
        ...report.equityChanges.directMovements.map((row) => ["Movimiento directo", row.account.code, row.account.name, row.balance]),
        ["Patrimonio final", "", "", report.equityChanges.closingEquity]
      ],
      numCols: [3],
      widths: [24, 14, 36, 18]
    });
  }

  for (const { key, rows, numCols, widths } of sheets) {
    if (statement !== "all" && statement !== key) continue;
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    styleNumericSheet(sheet, numCols, widths);
    XLSX.utils.book_append_sheet(workbook, sheet, titles[key].slice(0, 31));
  }
  return workbook;
}
