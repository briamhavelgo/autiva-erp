import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { AccountingReportData } from "@/lib/accounting-report-query";
import type { CashFlowStatement } from "@/lib/bank-reconciliation";
import { parseAccountingStatement, type AccountingStatement } from "@/lib/accounting-reports";

const styles = StyleSheet.create({
  page: { padding: 34, paddingBottom: 46, fontFamily: "Helvetica", fontSize: 8, color: "#17212b" },
  header: { marginBottom: 16, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#475569" },
  eyebrow: { color: "#64748b", fontSize: 7, marginBottom: 4 },
  title: { fontSize: 17, fontWeight: 700 },
  section: { marginTop: 12 },
  sectionTitle: { fontSize: 11, fontWeight: 700, marginBottom: 6 },
  table: { width: "100%" },
  row: { minHeight: 18, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: "#cbd5e1" },
  headerRow: { backgroundColor: "#e8eef3", fontWeight: 700 },
  totalRow: { backgroundColor: "#f1f5f9", fontWeight: 700 },
  kind: { width: "16%", padding: 4 },
  code: { width: "15%", padding: 4 },
  name: { width: "39%", padding: 4 },
  amount: { width: "30%", padding: 4, textAlign: "right" },
  trialCode: { width: "14%", padding: 4 },
  trialName: { width: "34%", padding: 4 },
  trialAmount: { width: "17.33%", padding: 4, textAlign: "right" },
  footer: { position: "absolute", right: 34, bottom: 20, color: "#64748b", fontSize: 7 }
});

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("es-DO", { style: "currency", currency }).format(value);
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
      <View style={[styles.row, styles.headerRow]}>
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
    cash_flow: "Flujo de efectivo"
  };
  const period = from || to ? `${from || "Inicio"} – ${to || "Actualidad"}` : "Todos";
  const accountById = new Map(report.accounts.map((account) => [account.id, account]));
  const incomeRows: Array<[string, string, string, string]> = [
    ...report.income.income.map((row): [string, string, string, string] => ["Ingreso", row.account.code, row.account.name, formatMoney(row.amount, currency)]),
    ...report.income.expenses.map((row): [string, string, string, string] => ["Gasto", row.account.code, row.account.name, formatMoney(row.amount, currency)]),
    ["Total", "", "Ingresos", formatMoney(report.income.incomeTotal, currency)],
    ["Total", "", "Gastos y costo", formatMoney(report.income.expenseTotal, currency)],
    ["Total", "", "Resultado neto", formatMoney(report.income.netIncome, currency)]
  ];
  const balanceRows: Array<[string, string, string, string]> = [
    ...report.balance.assetRows.map((row): [string, string, string, string] => ["Activo", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...report.balance.liabilityRows.map((row): [string, string, string, string] => ["Pasivo", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ...report.balance.equityRows.map((row): [string, string, string, string] => ["Patrimonio", row.account.code, row.account.name, formatMoney(row.balance, currency)]),
    ["Total", "", "Activos", formatMoney(report.balance.assets, currency)],
    ["Total", "", "Pasivos", formatMoney(report.balance.liabilities, currency)],
    ["Total", "", "Patrimonio + resultado", formatMoney(report.balance.equity, currency)],
    ["Total", "", "Cuadrado", report.balance.balanced ? "Sí" : "No"]
  ];

  return (
    <Document title={titles[statement]}>
      <Page size="A4" wrap style={styles.page}>
        <View style={styles.header} fixed>
          <Text style={styles.eyebrow}>AUTIVA ERP · CONTABILIDAD</Text>
          <Text style={styles.title}>{titles[statement]}</Text>
          <Text style={styles.eyebrow}>Período: {period}</Text>
        </View>
        {selected("income") && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Estado de resultados</Text>
          <StatementsTable rows={incomeRows} lastHeader="Monto" />
        </View>
        )}
        {selected("balance") && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Situación financiera (Balance general)</Text>
          <StatementsTable rows={balanceRows} lastHeader="Saldo" />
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
        {selected("trial_balance") && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Balanza de comprobación · {report.trial.balanced ? "Balanceado" : "Diferencia"}
          </Text>
          <View style={styles.table}>
            <View style={[styles.row, styles.headerRow]}>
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
          render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`}
        />
      </Page>
    </Document>
  );
}
