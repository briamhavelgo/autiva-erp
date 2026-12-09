import type { createSupabaseServerClient } from "@autiva/database";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { toCsv } from "@/lib/csv";
import { supplierDocumentTotal } from "@/lib/supplier-credit-note";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Hora de República Dominicana (America/Santo_Domingo): UTC-4 todo el año, sin horario de verano. */
const DR_UTC_OFFSET_MS = 4 * 3_600_000;

export const PAYABLES_AGING_HEADERS = [
  "Proveedor", "Moneda", "0-30 días", "31-60 días", "61-90 días", "Más de 90 días", "Vencido", "Total", "Anticipos sin aplicar", "Notas de crédito sin aplicar"
] as const;

export const PAYABLES_STATEMENT_HEADERS = [
  "Fecha", "Tipo", "Proveedor", "Cuenta por pagar", "Concepto", "Vencimiento", "Método", "Moneda", "Cargo", "Abono", "Saldo", "Referencia", "Pago en lote"
] as const;

export interface PayableSource {
  id: string;
  supplier_id: string | null;
  supplier: string | null;
  description: string | null;
  currency: string;
  amount: number;
  due_date: string | null;
  /** Instante de creación (timestamptz); la antigüedad se cuenta desde su fecha local. */
  created_at: string;
}

export interface PayablePaymentSource {
  id: string;
  payable_id: string;
  date: string;
  amount: number;
  method: string;
  /** Cheque, transferencia o referencia del pago. */
  reference?: string | null;
  /** Los pagos del mismo lote comparten este identificador. */
  batch_id?: string | null;
}

/** Anticipo entregado a un proveedor (solo los vigentes); `applied` es lo que ya se aplicó a cuentas por pagar. */
export interface SupplierAdvanceSource {
  id: string;
  supplier_id: string;
  supplier: string | null;
  currency: string;
  date: string;
  amount: number;
  applied: number;
  method: string;
  /** Solo en notas de crédito: el NCF, para identificarla en el estado de cuenta. */
  reference?: string;
}

export interface PayablesAgingRow {
  id: string;
  supplier: string;
  currency: string;
  age_0_30: number;
  age_31_60: number;
  age_61_90: number;
  age_over_90: number;
  /** Parte del saldo cuyo vencimiento ya pasó (informativa; ya está dentro de los tramos). */
  overdue_amount: number;
  balance_amount: number;
  /** Anticipos entregados que todavía no se aplican a una cuenta por pagar. Informativo: no reduce el saldo. */
  unapplied_advance_amount: number;
  /** Notas de crédito de proveedor que todavía no se aplican a una cuenta por pagar. Informativo: no reduce el saldo. */
  unapplied_credit_note_amount: number;
}

export type PayablesStatementRowType = "payable" | "payment" | "advance_application" | "credit_note_application" | "retention" | "advance" | "credit_note";

export interface PayablesStatementRow {
  id: string;
  date: string;
  type: PayablesStatementRowType;
  supplier: string;
  /** Cuenta por pagar de la línea; vacío en un anticipo sin aplicar, que todavía no pertenece a ninguna. */
  payable_id: string | null;
  description: string;
  due_date: string | null;
  method: string;
  currency: string;
  /** Aumenta lo que se debe (la cuenta por pagar). */
  debit_amount: number;
  /** Disminuye lo que se debe (pago o retención aplicada). */
  credit_amount: number;
  balance_amount: number;
  reference: string;
  /** Código corto de lote, vacío si el pago no pertenece a un lote. */
  batch: string;
  batch_id: string | null;
}

/** Código corto y estable del lote para leerlo en el estado de cuenta. */
export function batchShortCode(batchId: string): string {
  return batchId.replace(/-/g, "").slice(0, 8).toUpperCase();
}

const NO_SUPPLIER = "Sin proveedor";

function cents(value: number) {
  return Math.round(value * 100);
}

function fromCents(value: number) {
  return value / 100;
}

/** Fecha local dominicana (AAAA-MM-DD) de un instante. */
export function drLocalDate(instant: string): string {
  return new Date(Date.parse(instant) - DR_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string) {
  return Math.floor((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000);
}

/**
 * Antigüedad de saldos por proveedor y moneda. La antigüedad se cuenta desde la fecha de la cuenta por pagar.
 * `settledById` es lo aplicado hasta hoy (pagos más retenciones): el esquema no conserva saldos históricos,
 * así que el corte es siempre el día de la consulta.
 */
export function groupPayablesAging(
  payables: readonly PayableSource[],
  settledById: ReadonlyMap<string, number>,
  asOf: string,
  advances: readonly SupplierAdvanceSource[] = [],
  creditNotes: readonly SupplierAdvanceSource[] = []
): PayablesAgingRow[] {
  const groups = new Map<string, PayablesAgingRow>();
  const groupFor = (key: string, supplier: string | null, currency: string) => {
    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        supplier: supplier ?? NO_SUPPLIER,
        currency,
        age_0_30: 0,
        age_31_60: 0,
        age_61_90: 0,
        age_over_90: 0,
        overdue_amount: 0,
        balance_amount: 0,
        unapplied_advance_amount: 0,
        unapplied_credit_note_amount: 0
      };
      groups.set(key, group);
    }
    return group;
  };

  for (const payable of payables) {
    const balance = cents(payable.amount) - cents(settledById.get(payable.id) ?? 0);
    if (balance <= 0) continue;

    const group = groupFor(`${payable.supplier_id ?? `unlinked:${payable.id}`}:${payable.currency}`, payable.supplier, payable.currency);

    // Una cuenta de fecha futura (error de captura) cuenta como reciente en vez de salirse del reporte.
    const daysOld = Math.max(daysBetween(drLocalDate(payable.created_at), asOf), 0);
    const bucket = daysOld <= 30 ? "age_0_30" : daysOld <= 60 ? "age_31_60" : daysOld <= 90 ? "age_61_90" : "age_over_90";
    group[bucket] = fromCents(cents(group[bucket]) + balance);
    if (payable.due_date && payable.due_date < asOf) group.overdue_amount = fromCents(cents(group.overdue_amount) + balance);
    group.balance_amount = fromCents(cents(group.balance_amount) + balance);
  }

  // Un anticipo sin aplicar no reduce el saldo (al aplicarlo, el pago ya lo descuenta): se muestra aparte, y un proveedor
  // que solo tiene anticipos también aparece, con saldo en cero.
  for (const advance of advances) {
    const available = cents(advance.amount) - cents(advance.applied);
    if (available <= 0) continue;
    const group = groupFor(`${advance.supplier_id}:${advance.currency}`, advance.supplier, advance.currency);
    group.unapplied_advance_amount = fromCents(cents(group.unapplied_advance_amount) + available);
  }

  // Igual con las notas de crédito: al aplicarlas, el pago `credit_note` ya baja el saldo de la cuenta por pagar.
  for (const note of creditNotes) {
    const available = cents(note.amount) - cents(note.applied);
    if (available <= 0) continue;
    const group = groupFor(`${note.supplier_id}:${note.currency}`, note.supplier, note.currency);
    group.unapplied_credit_note_amount = fromCents(cents(group.unapplied_credit_note_amount) + available);
  }

  return [...groups.values()].sort(
    (a, b) => a.supplier.localeCompare(b.supplier, "es") || a.currency.localeCompare(b.currency)
  );
}

const TYPE_ORDER: Record<PayablesStatementRowType, number> = {
  payable: 0, payment: 1, advance_application: 2, credit_note_application: 3, retention: 4, advance: 5, credit_note: 6
};

/** Método de los pagos que salen de un anticipo ya entregado: no mueven dinero, cancelan el anticipo contra la cuenta. */
export const ADVANCE_PAYMENT_METHOD = "advance";

/** Método de los pagos que aplican una nota de crédito de proveedor: no mueven dinero, bajan la cuenta por pagar. */
export const CREDIT_NOTE_PAYMENT_METHOD = "credit_note";

/**
 * Estado de cuenta de un proveedor: cada cuenta por pagar aumenta el saldo y cada pago lo reduce.
 * Las retenciones (ITBIS/ISR) que se aplican junto a un pago no se detallan —el detalle fiscal es
 * restringido—, pero su efecto aparece como una línea de «retenciones» para que el saldo cuadre con
 * el total aplicado. El saldo corre por moneda.
 */
export function buildPayablesStatementRows(input: {
  payables: readonly PayableSource[];
  payments: readonly PayablePaymentSource[];
  settledById: ReadonlyMap<string, number>;
  /** Anticipos del proveedor: los que siguen sin aplicar se listan como líneas informativas sin efecto en el saldo. */
  advances?: readonly SupplierAdvanceSource[];
  /** Notas de crédito del proveedor: las que siguen sin aplicar se listan como líneas informativas sin efecto en el saldo. */
  creditNotes?: readonly SupplierAdvanceSource[];
}): PayablesStatementRow[] {
  const payableById = new Map(input.payables.map((payable) => [payable.id, payable]));
  const paymentsByPayable = new Map<string, PayablePaymentSource[]>();
  for (const payment of input.payments) {
    if (!payableById.has(payment.payable_id)) continue;
    const list = paymentsByPayable.get(payment.payable_id) ?? [];
    list.push(payment);
    paymentsByPayable.set(payment.payable_id, list);
  }

  type Event = Omit<PayablesStatementRow, "balance_amount">;
  const events: Event[] = [];
  for (const payable of input.payables) {
    const base = {
      supplier: payable.supplier ?? NO_SUPPLIER,
      payable_id: payable.id,
      description: payable.description ?? "",
      due_date: payable.due_date,
      currency: payable.currency
    };
    events.push({
      ...base, id: `payable:${payable.id}`, date: drLocalDate(payable.created_at), type: "payable",
      method: "", debit_amount: payable.amount, credit_amount: 0, reference: "", batch: "", batch_id: null
    });

    const payments = paymentsByPayable.get(payable.id) ?? [];
    let paidCents = 0;
    for (const payment of payments) {
      paidCents += cents(payment.amount);
      events.push({
        ...base, id: `payment:${payment.id}`, date: payment.date,
        type: payment.method === ADVANCE_PAYMENT_METHOD ? "advance_application" : payment.method === CREDIT_NOTE_PAYMENT_METHOD ? "credit_note_application" : "payment",
        method: payment.method, debit_amount: 0, credit_amount: payment.amount,
        reference: payment.reference ?? "", batch: payment.batch_id ? batchShortCode(payment.batch_id) : "", batch_id: payment.batch_id ?? null
      });
    }

    const retained = cents(input.settledById.get(payable.id) ?? 0) - paidCents;
    if (retained > 0) {
      const lastPayment = payments.reduce((latest, payment) => (payment.date > latest ? payment.date : latest), "");
      events.push({
        ...base, id: `retention:${payable.id}`, date: lastPayment || drLocalDate(payable.created_at), type: "retention",
        method: "", debit_amount: 0, credit_amount: fromCents(retained), reference: "", batch: "", batch_id: null
      });
    }
  }

  for (const advance of input.advances ?? []) {
    const available = cents(advance.amount) - cents(advance.applied);
    if (available <= 0) continue;
    events.push({
      id: `advance:${advance.id}`, date: advance.date, type: "advance", supplier: advance.supplier ?? NO_SUPPLIER, payable_id: null,
      description: `Anticipo sin aplicar: disponible ${fromCents(available).toFixed(2)} de ${advance.amount.toFixed(2)}`,
      due_date: null, method: advance.method, currency: advance.currency, debit_amount: 0, credit_amount: 0,
      reference: "", batch: "", batch_id: null
    });
  }

  for (const note of input.creditNotes ?? []) {
    const available = cents(note.amount) - cents(note.applied);
    if (available <= 0) continue;
    events.push({
      id: `credit_note:${note.id}`, date: note.date, type: "credit_note", supplier: note.supplier ?? NO_SUPPLIER, payable_id: null,
      description: `Nota de crédito ${note.reference ?? ""} sin aplicar: disponible ${fromCents(available).toFixed(2)} de ${note.amount.toFixed(2)}`.replace("  ", " "),
      due_date: null, method: note.method, currency: note.currency, debit_amount: 0, credit_amount: 0,
      reference: note.reference ?? "", batch: "", batch_id: null
    });
  }

  // Los pagos de un mismo lote quedan juntos dentro del día.
  events.sort((a, b) => a.date.localeCompare(b.date) || TYPE_ORDER[a.type] - TYPE_ORDER[b.type] || (a.batch_id ?? "").localeCompare(b.batch_id ?? "") || a.id.localeCompare(b.id));

  const running = new Map<string, number>();
  return events.map((event) => {
    const next = (running.get(event.currency) ?? 0) + cents(event.debit_amount) - cents(event.credit_amount);
    running.set(event.currency, next);
    return { ...event, balance_amount: fromCents(next) };
  });
}

export function toPayablesAgingCsv(rows: readonly PayablesAgingRow[]): string {
  return toCsv(
    PAYABLES_AGING_HEADERS,
    rows.map((row) => [row.supplier, row.currency, row.age_0_30, row.age_31_60, row.age_61_90, row.age_over_90, row.overdue_amount, row.balance_amount, row.unapplied_advance_amount, row.unapplied_credit_note_amount])
  );
}

export const PAYABLES_STATEMENT_TYPE_LABELS: Record<PayablesStatementRowType, string> = {
  payable: "Cuenta por pagar",
  payment: "Pago",
  advance_application: "Anticipo aplicado",
  credit_note_application: "Nota de crédito aplicada",
  retention: "Retenciones aplicadas",
  advance: "Anticipo sin aplicar",
  credit_note: "Nota de crédito sin aplicar"
};

export function toPayablesStatementCsv(rows: readonly PayablesStatementRow[]): string {
  return toCsv(
    PAYABLES_STATEMENT_HEADERS,
    rows.map((row) => [
      row.date, PAYABLES_STATEMENT_TYPE_LABELS[row.type], row.supplier, row.payable_id ?? "", row.description, row.due_date ?? "",
      row.method, row.currency, row.debit_amount, row.credit_amount, row.balance_amount, row.reference, row.batch
    ])
  );
}

export interface PayablesReportFilters {
  supplierId?: string;
  currency?: "DOP" | "USD";
}

async function readRows<T>(readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  return readPaginatedRows(readPage);
}

export async function fetchPayablesSupplierOptions(supabase: SupabaseClient, dealerId: string): Promise<Array<{ id: string; name: string }>> {
  return readRows((from, to) => supabase.from("suppliers")
    .select("id, name")
    .eq("dealer_id", dealerId)
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to));
}

async function fetchPayableSources(supabase: SupabaseClient, dealerId: string, filters: PayablesReportFilters): Promise<PayableSource[]> {
  const rows = await readRows((from, to) => {
    let query = supabase.from("payables")
      .select("id, supplier_id, description, currency, amount, due_date, created_at, suppliers(name)")
      .eq("dealer_id", dealerId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (filters.supplierId) query = query.eq("supplier_id", filters.supplierId);
    if (filters.currency) query = query.eq("currency", filters.currency);
    return query.range(from, to);
  });
  return rows.map((row) => ({
    id: row.id,
    supplier_id: row.supplier_id,
    supplier: row.suppliers?.name ?? null,
    description: row.description,
    currency: row.currency,
    amount: Number(row.amount),
    due_date: row.due_date,
    created_at: row.created_at
  }));
}

/** Anticipos vigentes (no anulados) con lo ya aplicado a cuentas por pagar, con los mismos filtros del reporte. */
async function fetchSupplierAdvanceSources(supabase: SupabaseClient, dealerId: string, filters: PayablesReportFilters): Promise<SupplierAdvanceSource[]> {
  const rows = await readRows((from, to) => {
    let query = supabase.from("supplier_advances")
      .select("id, supplier_id, advance_date, amount, currency, method, suppliers!supplier_advances_supplier_fkey(name)")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .order("advance_date", { ascending: true })
      .order("id", { ascending: true });
    if (filters.supplierId) query = query.eq("supplier_id", filters.supplierId);
    if (filters.currency) query = query.eq("currency", filters.currency);
    return query.range(from, to);
  });
  const appliedGroups = await Promise.all(splitIntoChunks(rows.map((row) => row.id), 500).map((ids) => readRows((from, to) => supabase.from("payments")
    .select("id, advance_id, amount")
    .eq("dealer_id", dealerId)
    .eq("record_status", "active")
    .in("advance_id", ids)
    .order("id", { ascending: true })
    .range(from, to))));
  const appliedByAdvance = new Map<string, number>();
  for (const application of appliedGroups.flat()) {
    if (!application.advance_id) continue;
    appliedByAdvance.set(application.advance_id, fromCents(cents(appliedByAdvance.get(application.advance_id) ?? 0) + cents(Number(application.amount))));
  }
  return rows.map((row) => ({
    id: row.id,
    supplier_id: row.supplier_id,
    supplier: row.suppliers?.name ?? null,
    currency: row.currency,
    date: row.advance_date,
    amount: Number(row.amount),
    applied: appliedByAdvance.get(row.id) ?? 0,
    method: row.method
  }));
}

/** Notas de crédito de proveedor vigentes con lo ya aplicado a cuentas por pagar, con los mismos filtros del reporte. */
async function fetchSupplierCreditNoteSources(supabase: SupabaseClient, dealerId: string, filters: PayablesReportFilters): Promise<SupplierAdvanceSource[]> {
  const rows = await readRows((from, to) => {
    let query = supabase.from("supplier_tax_documents")
      .select("id, supplier_id, supplier_name, ncf, issue_date, currency, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip")
      .eq("dealer_id", dealerId)
      .eq("document_kind", "credit_note")
      .eq("record_status", "active")
      .not("supplier_id", "is", null)
      .order("issue_date", { ascending: true })
      .order("id", { ascending: true });
    if (filters.supplierId) query = query.eq("supplier_id", filters.supplierId);
    if (filters.currency) query = query.eq("currency", filters.currency);
    return query.range(from, to);
  });
  const appliedGroups = await Promise.all(splitIntoChunks(rows.map((row) => row.id), 500).map((ids) => readRows((from, to) => supabase.from("payments")
    .select("id, credit_note_id, amount")
    .eq("dealer_id", dealerId)
    .eq("record_status", "active")
    .in("credit_note_id", ids)
    .order("id", { ascending: true })
    .range(from, to))));
  const appliedByNote = new Map<string, number>();
  for (const application of appliedGroups.flat()) {
    if (!application.credit_note_id) continue;
    appliedByNote.set(application.credit_note_id, fromCents(cents(appliedByNote.get(application.credit_note_id) ?? 0) + cents(Number(application.amount))));
  }
  return rows.flatMap((row) => row.supplier_id ? [{
    id: row.id,
    supplier_id: row.supplier_id,
    supplier: row.supplier_name,
    currency: row.currency,
    date: row.issue_date,
    amount: supplierDocumentTotal(row),
    applied: appliedByNote.get(row.id) ?? 0,
    method: CREDIT_NOTE_PAYMENT_METHOD,
    reference: row.ncf
  }] : []);
}

/** Total aplicado por cuenta por pagar (pagos más retenciones) sin exponer el detalle fiscal. */
async function fetchSettledTotals(supabase: SupabaseClient): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc("get_payable_settlement_totals");
  if (error) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");
  return new Map((data ?? []).map((row) => [row.payable_id, Number(row.settled_amount)]));
}

export async function fetchPayablesAgingReport(
  supabase: SupabaseClient,
  dealerId: string,
  filters: PayablesReportFilters,
  asOf = drLocalDate(new Date().toISOString())
): Promise<PayablesAgingRow[]> {
  const [payables, settledById, advances, creditNotes] = await Promise.all([
    fetchPayableSources(supabase, dealerId, filters), fetchSettledTotals(supabase), fetchSupplierAdvanceSources(supabase, dealerId, filters),
    fetchSupplierCreditNoteSources(supabase, dealerId, filters)
  ]);
  return groupPayablesAging(payables, settledById, asOf, advances, creditNotes);
}

export async function fetchPayablesStatementReport(
  supabase: SupabaseClient,
  dealerId: string,
  filters: PayablesReportFilters
): Promise<PayablesStatementRow[]> {
  const [payables, settledById, advances, creditNotes] = await Promise.all([
    fetchPayableSources(supabase, dealerId, filters), fetchSettledTotals(supabase), fetchSupplierAdvanceSources(supabase, dealerId, filters),
    fetchSupplierCreditNoteSources(supabase, dealerId, filters)
  ]);
  const payableIds = payables.map((payable) => payable.id);
  const paymentGroups = await Promise.all(splitIntoChunks(payableIds, 500).map((ids) => readRows((from, to) => supabase.from("payments")
    .select("id, payable_id, date, amount, method, reference, payment_batch_id")
    .eq("dealer_id", dealerId)
    .eq("record_status", "active")
    .in("payable_id", ids)
    .order("date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to))));
  const payments: PayablePaymentSource[] = paymentGroups.flat()
    .filter((row): row is typeof row & { payable_id: string } => row.payable_id !== null)
    .map((row) => ({
      id: row.id,
      payable_id: row.payable_id,
      date: row.date,
      amount: Number(row.amount),
      method: row.method,
      reference: row.reference,
      batch_id: row.payment_batch_id
    }));
  return buildPayablesStatementRows({ payables, payments, settledById, advances, creditNotes });
}
