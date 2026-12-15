import type { BankReconciliationSummary } from "@/lib/bank-reconciliation-summary";
import { toCsv } from "@/lib/csv";

export type BankReconciliationExportRow = {
  section: string;
  date: string;
  description: string;
  type: string;
  status: string;
  amount: number;
};

export function buildBankReconciliationExportData(summary: BankReconciliationSummary) {
  const money = (cents: number | null) => cents === null ? "N/D" : (cents / 100).toFixed(2);
  const amount = (tx: BankReconciliationSummary["monthlyTransactions"][number]) =>
    (tx.type === "income" ? 1 : -1) * tx.amount;
  const detailRows: BankReconciliationExportRow[] = [
    ...summary.priorInTransit.map((tx) => ({
      section: "Tránsito anterior (estado vigente)",
      date: tx.date,
      description: [tx.counterparty, tx.note].filter(Boolean).join(" · ") || "Movimiento bancario",
      type: tx.type === "income" ? "Ingreso" : "Egreso",
      status: "sin vínculo",
      amount: amount(tx)
    })),
    ...summary.monthlyTransactions.map((tx) => ({
      section: "Detalle del mes",
      date: tx.date,
      description: [tx.counterparty, tx.note].filter(Boolean).join(" · ") || "Movimiento bancario",
      type: tx.type === "income" ? "Ingreso" : "Egreso",
      status: summary.classifications.get(tx.id) ?? "sin vínculo",
      amount: amount(tx)
    }))
  ];
  const reconciledCents = summary.monthlyTransactions.reduce((total, tx) =>
    total + (summary.classifications.get(tx.id) === "conciliada" ? Math.round(amount(tx) * 100) : 0), 0);
  const inTransitCents = summary.monthlyTransactions.reduce((total, tx) =>
    total + (summary.classifications.get(tx.id) === "sin vínculo" ? Math.round(amount(tx) * 100) : 0), 0);
  const summaryRows: [string, string][] = [
    ["Período", summary.month],
    ["Fecha de corte", summary.cutoffDate],
    ["Saldo inicial", money(summary.openingBalanceCents)],
    ["Saldo en libros", money(summary.bookBalanceCents)],
    ["Saldo en banco", money(summary.statementBalanceCents)],
    ["Diferencia (banco − libros)", money(summary.differenceCents)],
    ["Neto conciliado", money(reconciledCents)],
    ["Tránsito del mes", money(inTransitCents)],
    ["Tránsito anterior (estado vigente)", String(summary.priorInTransit.length)],
    ["Movimientos conciliados", String(summary.counts.reconciledCount)],
    ["Movimientos en tránsito", String(summary.counts.inTransit)],
    ["Conflictos", String(summary.counts.conflictCount)]
  ];

  return {
    summaryRows,
    detailRows
  };
}

export function toBankReconciliationCsv(
  data: ReturnType<typeof buildBankReconciliationExportData>,
  { accountName, currency }: { accountName: string; currency: string }
): string {
  const moneyLabels = new Set([
    "Saldo inicial", "Saldo en libros", "Saldo en banco", "Diferencia (banco − libros)",
    "Neto conciliado", "Tránsito del mes"
  ]);
  return `\uFEFF${toCsv(
    ["Sección", "Fecha", "Descripción", "Tipo", "Estado", "Monto"],
    [
      ["Resumen", "Cuenta", accountName],
      ["Resumen", "Moneda", currency],
      ...data.summaryRows.map(([label, value]) => [
        "Resumen", label, moneyLabels.has(label) && value !== "N/D" ? Number(value) : value
      ]),
      ...data.detailRows.map(({ section, date, description, type, status, amount }) =>
        [section, date, description, type, status, Number(amount.toFixed(2))])
    ]
  )}`;
}
