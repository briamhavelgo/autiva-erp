import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { AccountingReportData } from "@/lib/accounting-report-query";
import type { CashFlowStatement } from "@/lib/bank-reconciliation";
import {
  compareMetric,
  parseAccountingStatement,
  type AccountingStatement,
  type BalanceSheetRow
} from "@/lib/accounting-reports";

const styles = StyleSheet.create({
  page: { padding: 34, paddingBottom: 46, fontFamily: "Helvetica", fontSize: 8, color: "#17212b" },
  header: { marginBottom: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#475569" },
  eyebrow: { color: "#64748b", fontSize: 7, marginBottom: 3 },
  title: { fontSize: 16, fontWeight: 700, marginBottom: 3 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 11, fontWeight: 700, marginBottom: 6 },
  table: { width: "100%" },
  row: { minHeight: 18, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: "#cbd5e1" },
  headerRow: { backgroundColor: "#e8eef3", fontWeight: 700 },
  totalRow: { backgroundColor: "#f1f5f9", fontWeight: 700 },
  kind: { width: "16%", padding: 4 },
  code: { width: "14%", padding: 4 },
  name: { width: "40%", padding: 4 },
  amount: { width: "30%", padding: 4, textAlign: "right" },
  compKind: { width: "14%", padding: 3 },
  compCode: { width: "10%", padding: 3 },
  compName: { width: "26%", padding: 3 },
  compAmount: { width: "16.6%", padding: 3, textAlign: "right" },
  trialCode: { width: "14%", padding: 4 },
  trialName: { width: "34%", padding: 4 },
  trialAmount: { width: "17.33%", padding: 4, textAlign: "right" },
  footer: { position: "absolute", right: 34, bottom: 20, color: "#64748b", fontSize: 7 }
});

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("es-DO", { style: "currency", currency }).format(value);
}

function formatPct(value: number | null) {
  if (value === null) return "N/A";
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function StatementsTable({
  rows,
  lastHeader
}: {
  rows: Array<[string, string, string, string]>;
  lastHeader: string;
}) {
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.headerRow]} fixed>
        <Text style={styles.kind}>Tipo</Text>
        <Text style={styles.code}>Código</Text>
        <Text style={styles.name}>Cuenta</Text>
        <Text style={styles.amount}>{lastHeader}</Text>
      </View>
      {rows.map((row, index) => (
        <View key={`${row[0]}-${row[1]}-${index}`} style={[styles.row, row[0] === "Total" ? styles.totalRow : {}]}>
          <Text style={styles.kind}>{row[0]}</Text>
          <Text style={styles.code}>{row[1]}</Text>
          <Text style={styles.name}>{row[2]}</Text>
          <Text style={styles.amount}>{row[3]}</Text>
        </View>
      ))}
    </View>
  );
}

function ComparativeTable({
  rows,
  currentLabel,
  previousLabel
}: {
  rows: Array<[string, string, string, string, string, string]>;
  currentLabel: string;
  previousLabel: string;
}) {
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.headerRow]} fixed>
        <Text style={styles.compKind}>Tipo</Text>
        <Text style={styles.compCode}>Código</Text>
        <Text style={styles.compName}>Cuenta</Text>
        <Text style={styles.compAmount}>{currentLabel}</Text>
        <Text style={styles.compAmount}>{previousLabel}</Text>
        <Text style={styles.compAmount}>Var. / %</Text>
      </View>
      {rows.map((row, index) => (
        <View key={`${row[0]}-${row[1]}-${index}`} style={[styles.row, row[0] === "Total" ? styles.totalRow : {}]}>
          <Text style={styles.compKind}>{row[0]}</Text>
          <Text style={styles.compCode}>{row[1]}</Text>
          <Text style={styles.compName}>{row[2]}</Text>
          <Text style={styles.compAmount}>{row[3]}</Text>
          <Text style={styles.compAmount}>{row[4]}</Text>
          <Text style={styles.compAmount}>{row[5]}</Text>
        </View>
      ))}
    </View>
  );
}

export function AccountingStatementsPdf({
  report,
  currency,
  statement: statementValue,
  cashFlow,
  from,
  to
}: {
  report: AccountingReportData;
  currency: string;
  statement?: string | null;
  cashFlow: CashFlowStatement;
  from?: string;
  to?: string;
}) {
  const statement = parseAccountingStatement(statementValue);
  const selected = (key: AccountingStatement) => statement === "all" || statement === key;
  const titles: Record<AccountingStatement, string> = {
    all: "Estados financieros",
    trial_balance: "Balanza de comprobación",
    income: "Estado de resultados",
    balance: "Situación financiera (Balance general)",
    cash_flow: "Flujo de efectivo",
    equity_changes: "Variación de capital"
  };
  const period = from || to ? `${from || "Inicio"} – ${to || "Actualidad"}` : "Todos";
  const emittedAt = new Date().toLocaleString("es-DO");
  const accountById = new Map(report.accounts.map((account) => [account.id, account]));
  const currentAssets = report.balance.currentAssets ?? report.balance.assetRows;
  const nonCurrentAssets = report.balance.nonCurrentAssets ?? [];
  const currentLiabilities = report.balance.currentLiabilities ?? report.balance.liabilityRows;
  const nonCurrentLiabilities = report.balance.nonCurrentLiabilities ?? [];
  const orderRows = report.balance.orderRows ?? [];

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

  const incomeRows: Array<[string, string, string, string]> = [
    ...report.income.rows.map((row): [string, string, string, string] => ["Resumen", "", row.label, formatMoney(row.amount, currency)]),
    ...(report.income.structure === "detailed"
      ? [
          ...report.income.income.map((row): [string, string, string, string] => ["Ingreso", row.account.code, row.account.name, formatMoney(row.amount, currency)]),
          ...report.income.expenses.map((row): [string, string, string, string] => ["Costo/Gasto", row.account.code, row.account.name, formatMoney(row.amount, currency)])
        ]
      : [])
  ];
  const incomeCompRows: Array<[string, string, string, string, string, string]> = comparison
    ? [
        ...report.income.rows.map((row): [string, string, string, string, string, string] => {
          const cmp = compareMetric(row.amount, compIncomeByLabel.get(row.label) ?? 0);
          return ["Resumen", "", row.label, formatMoney(cmp.current, currency), formatMoney(cmp.previous, currency), `${formatMoney(cmp.delta, currency)} (${formatPct(cmp.deltaPct)})`];
        }),
        ...(report.income.structure === "detailed"
          ? [
              ...report.income.income.map((row): [string, string, string, string, string, string] => {
                const cmp = compareMetric(row.amount, compIncomeAccount.get(row.account.id) ?? 0);
                return ["Ingreso", row.account.code, row.account.name, formatMoney(cmp.current, currency), formatMoney(cmp.previous, currency), `${formatMoney(cmp.delta, currency)} (${formatPct(cmp.deltaPct)})`];
              }),
              ...report.income.expenses.map((row): [string, string, string, string, string, string] => {
                const cmp = compareMetric(row.amount, compIncomeAccount.get(row.account.id) ?? 0);
                return ["Costo/Gasto", row.account.code, row.account.name, formatMoney(cmp.current, currency), formatMoney(cmp.previous, currency), `${formatMoney(cmp.delta, currency)} (${formatPct(cmp.deltaPct)})`];
              })
            ]
          : [])
      ]
    : [];

  const balanceRows: Array<[string, string, string, string]> = [
    ...currentAssets.map((row): [string, string, string, string] => ["Activo cte.", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...nonCurrentAssets.map((row): [string, string, string, string] => ["Activo no cte.", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...currentLiabilities.map((row): [string, string, string, string] => ["Pasivo cte.", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...nonCurrentLiabilities.map((row): [string, string, string, string] => ["Pasivo no cte.", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...report.balance.equityRows.map((row): [string, string, string, string] => ["Patrimonio", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...orderRows.map((row): [string, string, string, string] => ["De orden", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ["Total", "", "Activos", formatMoney(report.balance.assets, currency)],
    ["Total", "", "Pasivos", formatMoney(report.balance.liabilities, currency)],
    ["Total", "", "Patrimonio + resultado", formatMoney(report.balance.equity, currency)],
    ...(orderRows.length > 0 ? [["Total", "", "Cuentas de orden", formatMoney(report.balance.orderTotal ?? 0, currency)] as [string, string, string, string]] : []),
    ["Total", "", "Cuadrado", report.balance.balanced ? "Sí" : "No"]
  ];
  const mapCompBalanceRow = (kind: string, row: BalanceSheetRow): [string, string, string, string, string, string] => {
    const cmp = compareMetric(row.balance, compBalanceMap.get(row.account.id) ?? 0);
    return [kind, row.account.code, row.account.name, formatMoney(cmp.current, currency), formatMoney(cmp.previous, currency), `${formatMoney(cmp.delta, currency)} (${formatPct(cmp.deltaPct)})`];
  };
  const balanceCompRows: Array<[string, string, string, string, string, string]> = comparison
    ? [
        ...currentAssets.map((row) => mapCompBalanceRow("Activo cte.", row)),
        ...nonCurrentAssets.map((row) => mapCompBalanceRow("Activo no cte.", row)),
        ...currentLiabilities.map((row) => mapCompBalanceRow("Pasivo cte.", row)),
        ...nonCurrentLiabilities.map((row) => mapCompBalanceRow("Pasivo no cte.", row)),
        ...report.balance.equityRows.map((row) => mapCompBalanceRow("Patrimonio", row)),
        ["Total", "", "Activos", formatMoney(report.balance.assets, currency), formatMoney(comparison.balance.assets, currency), formatMoney(compareMetric(report.balance.assets, comparison.balance.assets).delta, currency)],
        ["Total", "", "Pasivos", formatMoney(report.balance.liabilities, currency), formatMoney(comparison.balance.liabilities, currency), formatMoney(compareMetric(report.balance.liabilities, comparison.balance.liabilities).delta, currency)],
        ["Total", "", "Patrimonio + resultado", formatMoney(report.balance.equity, currency), formatMoney(comparison.balance.equity, currency), formatMoney(compareMetric(report.balance.equity, comparison.balance.equity).delta, currency)]
      ]
    : [];

  return (
    <Document title={titles[statement]}>
      <Page size="A4" wrap style={styles.page}>
        <View style={styles.header} fixed>
          <Text style={styles.eyebrow}>
            {report.dealerHeader
              ? `${report.dealerHeader.name}${report.dealerHeader.rnc ? ` · RNC: ${report.dealerHeader.rnc}` : ""} · MONEDA: ${currency}`
              : `AUTIVA ERP · CONTABILIDAD · MONEDA: ${currency}`}
          </Text>
          <Text style={styles.title}>{titles[statement]}</Text>
          <Text style={styles.eyebrow}>
            Período: {period}{comparison ? ` · Comparativo: ${comparison.periodLabel}` : ""}
          </Text>
        </View>
        {selected("income") && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Estado de resultados</Text>
            {comparison
              ? <ComparativeTable rows={incomeCompRows} currentLabel="Actual" previousLabel="Anterior" />
              : <StatementsTable rows={incomeRows} lastHeader="Monto" />}
          </View>
        )}
        {selected("balance") && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Situación financiera (Balance general)</Text>
            {comparison
              ? <ComparativeTable rows={balanceCompRows} currentLabel="Actual" previousLabel="Anterior" />
              : <StatementsTable rows={balanceRows} lastHeader="Saldo" />}
          </View>
        )}
        {selected("cash_flow") && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Flujo de efectivo</Text>
            <StatementsTable
              rows={[
                ...cashFlow.rows.map((row): [string, string, string, string] => [
                  row.category,
                  "",
                  "",
                  `${formatMoney(row.net, currency)} (E: ${formatMoney(row.inflows, currency)} · S: ${formatMoney(row.outflows, currency)})`
                ]),
                ["Total", "", "Flujo neto", formatMoney(cashFlow.netCashFlow, currency)]
              ]}
              lastHeader="Entradas / salidas / neto"
            />
          </View>
        )}
        {selected("equity_changes") && report.equityChanges && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Variación de capital</Text>
            <StatementsTable
              rows={[
                ["Saldo", "", "Patrimonio inicial", formatMoney(report.equityChanges.openingEquity, currency)],
                ["Resultado", "", "Resultado neto del período", formatMoney(report.equityChanges.netIncome, currency)],
                ...report.equityChanges.directMovements.map((row): [string, string, string, string] => [
                  "Movimiento",
                  row.account.code,
                  row.account.name,
                  formatMoney(row.balance, currency)
                ]),
                ["Total", "", "Patrimonio final", formatMoney(report.equityChanges.closingEquity, currency)]
              ]}
              lastHeader="Monto"
            />
          </View>
        )}
        {selected("trial_balance") && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Balanza de comprobación · {report.trial.balanced ? "Balanceado" : "Diferencia"}
            </Text>
            <View style={styles.table}>
              <View style={[styles.row, styles.headerRow]} fixed>
                <Text style={styles.trialCode}>Código</Text>
                <Text style={styles.trialName}>Cuenta</Text>
                <Text style={styles.trialAmount}>Débito</Text>
                <Text style={styles.trialAmount}>Crédito</Text>
                <Text style={styles.trialAmount}>Saldo</Text>
              </View>
              {report.trial.rows.map((row) => {
                const account = accountById.get(row.accountId);
                return (
                  <View key={row.accountId} style={styles.row}>
                    <Text style={styles.trialCode}>{account?.code ?? row.accountId}</Text>
                    <Text style={styles.trialName}>{account?.name ?? ""}</Text>
                    <Text style={styles.trialAmount}>{formatMoney(Number(row.debitCents) / 100, currency)}</Text>
                    <Text style={styles.trialAmount}>{formatMoney(Number(row.creditCents) / 100, currency)}</Text>
                    <Text style={styles.trialAmount}>{formatMoney(Number(row.balanceCents) / 100, currency)}</Text>
                  </View>
                );
              })}
              <View style={[styles.row, styles.totalRow]}>
                <Text style={styles.trialCode}>Totales</Text>
                <Text style={styles.trialName} />
                <Text style={styles.trialAmount}>{formatMoney(Number(report.trial.totalDebitCents) / 100, currency)}</Text>
                <Text style={styles.trialAmount}>{formatMoney(Number(report.trial.totalCreditCents) / 100, currency)}</Text>
                <Text style={styles.trialAmount}>{report.trial.balanced ? "OK" : "Diferencia"}</Text>
              </View>
            </View>
          </View>
        )}
        <Text
          fixed
          style={styles.footer}
          render={({ pageNumber, totalPages }) => `Emitido ${emittedAt} · Página ${pageNumber} de ${totalPages}`}
        />
      </Page>
    </Document>
  );
}
