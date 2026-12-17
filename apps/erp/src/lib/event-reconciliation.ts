export interface EventReconciliationRow {
  event_scope: string;
  source_type: string;
  source_id: string;
  document_no: string;
  event_date: string;
  currency: string;
  expected_amount: number;
  posted_amount: number;
  outbox_status: string | null;
  last_error: string | null;
  journal_entry_id: string | null;
  entry_no: number | null;
  vehicle_id: string | null;
  customer_id: string | null;
  invoice_id: string | null;
  reconciliation_status: string;
}

export const RECONCILIATION_STATUS = {
  reconciled: { label: "Conciliado", className: "bg-emerald-100 text-emerald-800" },
  pending: { label: "Pendiente", className: "bg-amber-100 text-amber-800" },
  amount_mismatch: { label: "Diferencia", className: "bg-red-100 text-red-800" },
  failed: { label: "Fallido", className: "bg-red-100 text-red-800" },
  missing: { label: "Sin asiento", className: "bg-gray-100 text-gray-800" },
  superseded: { label: "Reemplazado por factura", className: "bg-gray-100 text-gray-800" }
} as const;

export const RECONCILIATION_STATUSES = Object.keys(RECONCILIATION_STATUS) as Array<keyof typeof RECONCILIATION_STATUS>;

export function filterEventReconciliationRows(rows: EventReconciliationRow[], status?: string): EventReconciliationRow[] {
  return RECONCILIATION_STATUSES.includes(status as keyof typeof RECONCILIATION_STATUS)
    ? rows.filter((row) => row.reconciliation_status === status)
    : rows;
}

export function eventScopeLabel(scope: string): string {
  return scope.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function toEventReconciliationCsv(rows: EventReconciliationRow[]): string {
  const csvCell = (value: string | number | null) => {
    const text = value == null ? "" : String(value);
    const safe = typeof value === "string" && /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
    return `"${safe.replaceAll('"', '""')}"`;
  };
  const header = ["Tipo", "Documento", "Fecha", "Moneda", "Esperado", "Contabilizado", "Diferencia", "Estado", "Error"];
  const lines = rows.map((row) => [
    eventScopeLabel(row.event_scope),
    row.document_no || (row.entry_no == null ? "" : `#${row.entry_no}`),
    row.event_date,
    row.currency,
    row.expected_amount,
    row.posted_amount,
    Math.round((row.expected_amount - row.posted_amount) * 100) / 100,
    RECONCILIATION_STATUS[row.reconciliation_status as keyof typeof RECONCILIATION_STATUS]?.label ?? row.reconciliation_status,
    row.last_error
  ]);
  return [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
}
