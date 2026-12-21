import type { createSupabaseServerClient } from "@autiva/database";
import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { VEHICLE_SOURCE_LABELS } from "@/lib/format";
import { VEHICLE_TRACKING_LABELS } from "@/lib/vehicle-tracking";
import { toCsv } from "@/lib/csv";
import { PAYABLES_AGING_HEADERS, PAYABLES_STATEMENT_HEADERS } from "@/lib/payables-reports";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AdminSupabaseClient = ReturnType<typeof createSupabaseAdminClient>;

export const OPERATIONAL_REPORTS = {
  sales: { title: "Ventas", description: "Facturas emitidas y sus datos comerciales.", module: "sales", filename: "ventas.csv" },
  receivables: { title: "Cuentas por cobrar", description: "Saldo y vencimientos según el auxiliar de cuentas por cobrar.", module: "finance", filename: "cuentas-por-cobrar.csv" },
  "receivables-aging": { title: "Antigüedad de saldos", description: "Saldo pendiente por cuota según los días transcurridos desde su vencimiento; lo aplicado es actual. No calcula mora ni intereses.", module: "finance", filename: "antiguedad-saldos.csv" },
  "receivables-statement": { title: "Estado de cuenta", description: "Facturas, cuentas por cobrar, vencimientos y cobros en orden cronológico.", module: "finance", filename: "estado-de-cuenta.csv" },
  "receivables-receipts": { title: "Recibos y anticipos", description: "Pagos de CxC y anticipos de órdenes sin aplicar a una cuenta por cobrar.", module: "finance", filename: "recibos-anticipos.csv" },
  "receivables-by-client": { title: "Saldo por cliente", description: "Total, pagos aplicados y saldo por cliente y moneda.", module: "finance", filename: "saldo-por-cliente.csv" },
  "payables-aging": { title: "Antigüedad de cuentas por pagar", description: "Saldo por proveedor y moneda según los días desde la fecha de cada cuenta por pagar. El saldo aplicado es el actual.", module: "finance", filename: "antiguedad-cuentas-por-pagar.csv" },
  "payables-statement": { title: "Estado de cuenta del proveedor", description: "Cuentas por pagar, pagos, anticipos aplicados y retenciones de un proveedor en orden cronológico, con el saldo corriente; lista aparte los anticipos sin aplicar.", module: "finance", filename: "estado-de-cuenta-proveedor.csv" },
  inventory: { title: "Inventario propio", description: "Unidades propias y costos capitalizados validados.", module: "inventory", filename: "inventario-propio.csv" },
  consignments: { title: "Inventario en consignación", description: "Unidades de terceros, condiciones registradas y estado operativo.", module: "purchases", filename: "consignaciones.csv" },
  "cost-of-sales": { title: "Costo de venta", description: "Costo reconocido y margen almacenado por unidad; requiere lectura de finanzas.", module: "finance", filename: "costo-de-ventas.csv" },
  "vehicle-history": { title: "Historial por vehículo", description: "Eventos comerciales, costos y asientos visibles para roles con lectura de finanzas.", module: "finance", filename: "historial-por-vehiculo.csv" },
  "dealer-reservations": { title: "Reservas para dealers", description: "Reservas activas, vencidas, canceladas y las que terminaron en venta.", module: "sales", filename: "reservas-dealers.csv" },
  referrals: { title: "Referidos y conversiones", description: "Referidos registrados y los que generaron una reserva o una venta.", module: "sales", filename: "referidos.csv" },
  conduces: { title: "Conduces de salida", description: "Vehículos fuera ahora, conduces atrasados, pendientes de firma e historial por vehículo y por cliente.", module: "inventory", filename: "conduces.csv" }
} as const;

export type OperationalReport = keyof typeof OPERATIONAL_REPORTS;

export const OPERATIONAL_REPORT_HEADERS: Record<OperationalReport, readonly string[]> = {
  sales: ["Fecha", "NCF", "Factura", "Orden", "VIN", "Cliente", "Origen", "Modalidad", "Vendedor", "Moneda", "Neto", "Cargos", "ITBIS", "Total", "Estado"],
  receivables: ["Cliente", "Factura", "Deudor", "Fecha", "Vencimiento", "Moneda", "Total", "Aplicado", "Saldo", "Días de mora"],
  "receivables-aging": ["Cliente", "Moneda", "Por vencer", "1-30 días", "31-60 días", "61-90 días", "Más de 90 días", "Total"],
  "receivables-statement": ["Fecha", "Tipo", "Cliente", "Factura", "CxC", "Vencimiento", "Método", "Moneda", "Importe", "Débito", "Crédito", "Saldo", "Estado", "Aplicación"],
  "receivables-receipts": ["Fecha", "Cliente", "Factura", "CxC", "Método", "Moneda", "Importe", "ITBIS retenido", "Estado", "Aplicación"],
  "receivables-by-client": ["Cliente", "Moneda", "Total", "Aplicado", "Saldo", "Documentos"],
  "payables-aging": PAYABLES_AGING_HEADERS,
  "payables-statement": PAYABLES_STATEMENT_HEADERS,
  inventory: ["VIN", "Stock", "Marca", "Modelo", "Origen", "Fecha de ingreso", "Ubicación", "Estado", "Moneda", "Compra (referencia)", "Costo validado DOP", "Validación", "Sucursal"],
  consignments: ["VIN", "Propietario", "Recepción", "Valor pactado", "Moneda pactada", "Precio", "Moneda precio", "Comisión", "Estado", "Saldo propietario"],
  "cost-of-sales": ["VIN", "Factura", "Orden", "Fecha", "Tipo", "Costo DOP", "Estado del costo", "Versión de política", "Margen DOP"],
  "vehicle-history": ["Fecha", "Tipo de evento", "Referencia", "Descripción", "Estado", "Actor", "Importe", "Moneda"],
  "dealer-reservations": ["Reservada", "Vence", "Unidad", "VIN", "Dealer aliado", "Responsable", "Estado", "Venta", "Cierre", "Motivo"],
  referrals: ["Fecha", "Quién refiere", "Tipo de referente", "Referido", "Tipo de referido", "Responsable", "Estado", "Conversión", "Reserva", "Venta", "Estado de la venta"],
  conduces: ["Conduce", "Salida", "Motivo", "Vehículo", "VIN", "Cliente", "Chofer", "Ubicación de salida", "Destino", "Entrega", "Recibe", "Regreso esperado", "Regreso", "Km de salida", "Km de regreso", "Combustible de salida", "Combustible de regreso", "Condición de salida", "Condición de regreso", "Recibió al regreso", "Estado", "Firmado", "Venta"]
};

const RECEIVABLE_STATUSES = ["cancelled", "active", "paid", "defaulted"] as const;
const VEHICLE_STATUSES = ["in_transit", "in_stock", "available", "reserved", "sold", "in_repair", "consigned", "in_auction", "returned", "lost"] as const;
const ACTIVE_VEHICLE_STATUSES = ["in_transit", "in_stock", "available", "reserved", "in_repair", "in_auction"] as const;
const CONSIGNMENT_STATUSES = ["in", "sold", "returned"] as const;

export interface ReportFilters {
  from?: string;
  to?: string;
  asOf?: string;
  status?: string;
  currency?: "DOP" | "USD";
  ncf?: string;
  customer?: string;
  customerId?: string;
  /** Proveedor: filtro de los reportes de cuentas por pagar. */
  supplierId?: string;
  vin?: string;
  owner?: string;
  /** Dealer aliado y responsable: filtros de los reportes de reservas y referidos. */
  alliedDealerId?: string;
  responsibleId?: string;
}

export interface SalesReportRow {
  id: string;
  issue_date: string;
  ncf: string;
  invoice_no: string;
  order_no: string;
  vin: string;
  customer: string;
  origin: string;
  modality: string;
  seller: string | null;
  currency: string;
  net_amount: number | null;
  charges_amount: number | null;
  itbis_amount: number;
  total_amount: number;
  status: string;
}

export interface ReceivablesReportRow {
  id: string;
  customer: string;
  invoice_no: string;
  debtor: string;
  start_date: string;
  due_date: string | null;
  currency: string;
  total_amount: number;
  applied_amount: number | null;
  balance_amount: number | null;
  days_overdue: number;
}

export interface ReceivableReportSource {
  id: string;
  customer_id: string | null;
  customer: string;
  description: string | null;
  start_date: string;
  total: number;
  currency: string;
  status: string;
  sale_order_id: string | null;
}

export interface ReceivableAmortizationSource {
  id: string;
  receivable_id: string;
  due_date: string;
  amount: number;
  paid_amount: number;
  status: string;
}

export interface ReceivablePaymentSource {
  id: string;
  date: string;
  amount: number;
  itbis_retained: number;
  currency: string;
  method: string;
  note: string | null;
  record_status: string;
  receivable_id: string | null;
  sale_order_id: string | null;
}

export interface ReceivablesAgingRow {
  id: string;
  customer: string;
  currency: string;
  age_current: number;
  age_1_30: number;
  age_31_60: number;
  age_61_90: number;
  age_over_90: number;
  total_amount: number;
  applied_amount: number;
  balance_amount: number;
}

export interface ReceivablesByClientRow {
  id: string;
  customer: string;
  currency: string;
  total_amount: number;
  applied_amount: number;
  balance_amount: number;
  document_count: number;
}

export interface ReceivablesStatementRow {
  id: string;
  date: string;
  type: "receivable" | "maturity" | "payment" | "advance";
  customer: string;
  invoice_no: string;
  receivable_id: string;
  due_date: string | null;
  method: string;
  currency: string;
  amount: number;
  debit_amount: number;
  credit_amount: number;
  balance_amount: number;
  status: string;
  application: string;
}

export interface ReceivablesReceiptRow {
  id: string;
  date: string;
  customer: string;
  invoice_no: string;
  receivable_id: string | null;
  method: string;
  currency: string;
  amount: number;
  itbis_retained: number;
  status: string;
  application: string;
}

export interface OwnInventoryReportRow {
  id: string;
  vin: string;
  stock_no: string;
  make: string;
  model: string;
  source: string;
  entered_at: string;
  location: string;
  status: string;
  currency: string;
  reference_purchase_price: number | null;
  validated_cost_amount: number | null;
  cost_status: "validated" | "pending";
  branch: string;
}

export interface ConsignmentReportRow {
  id: string;
  vin: string;
  owner: string;
  received_at: string;
  agreed_amount: number | null;
  currency: string;
  price_amount: number | null;
  price_currency: string;
  commission_amount: number | null;
  status: string;
  owner_balance_amount: number | null;
}

export interface CostOfSalesReportRow {
  id: string;
  vin: string;
  invoice_no: string;
  order_no: string;
  recognized_at: string;
  sale_kind: string;
  cost_amount: number | null;
  cost_status: string;
  cost_policy_version: string;
  margin_amount: number | null;
}

export interface VehicleHistoryEvent {
  id: string;
  occurred_at: string;
  type: string;
  reference: string;
  description?: string | null;
  status: string | null;
  actor: string | null;
  amount: number | null;
  currency: string | null;
}

export function toSalesCsv(rows: SalesReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.sales,
    rows.map((row) => [row.issue_date, row.ncf, row.invoice_no, row.order_no, row.vin, row.customer, row.origin, row.modality, row.seller, row.currency, row.net_amount, row.charges_amount, row.itbis_amount, row.total_amount, row.status])
  );
}

export function toReceivablesCsv(rows: ReceivablesReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.receivables,
    rows.map((row) => [row.customer, row.invoice_no, row.debtor, row.start_date, row.due_date, row.currency, row.total_amount, row.applied_amount, row.balance_amount, row.days_overdue])
  );
}

export function toReceivablesAgingCsv(rows: ReceivablesAgingRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["receivables-aging"],
    rows.map((row) => [row.customer, row.currency, row.age_current, row.age_1_30, row.age_31_60, row.age_61_90, row.age_over_90, row.balance_amount])
  );
}

export function toReceivablesStatementCsv(rows: ReceivablesStatementRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["receivables-statement"],
    rows.map((row) => [row.date, row.type, row.customer, row.invoice_no, row.receivable_id, row.due_date, row.method, row.currency, row.amount, row.debit_amount, row.credit_amount, row.balance_amount, row.status, row.application])
  );
}

export function toReceivablesReceiptsCsv(rows: ReceivablesReceiptRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["receivables-receipts"],
    rows.map((row) => [row.date, row.customer, row.invoice_no, row.receivable_id, row.method, row.currency, row.amount, row.itbis_retained, row.status, row.application])
  );
}

export function toReceivablesByClientCsv(rows: ReceivablesByClientRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["receivables-by-client"],
    rows.map((row) => [row.customer, row.currency, row.total_amount, row.applied_amount, row.balance_amount, row.document_count])
  );
}

export function toOwnInventoryCsv(rows: OwnInventoryReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.inventory,
    rows.map((row) => [row.vin, row.stock_no, row.make, row.model, row.source, row.entered_at, row.location, row.status, row.currency, row.reference_purchase_price, row.validated_cost_amount, row.cost_status === "validated" ? "Validado" : "Pendiente", row.branch])
  );
}

export function toConsignmentCsv(rows: ConsignmentReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS.consignments,
    rows.map((row) => [row.vin, row.owner, row.received_at, row.agreed_amount, row.currency, row.price_amount, row.price_currency, row.commission_amount, row.status === "in" ? "En consignación" : row.status, row.owner_balance_amount])
  );
}

export function toCostOfSalesCsv(rows: CostOfSalesReportRow[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["cost-of-sales"],
    rows.map((row) => [
      row.vin,
      row.invoice_no,
      row.order_no,
      row.recognized_at,
      row.sale_kind === "consignment" ? "Consignación" : "Propia",
      row.cost_status === "validated" && row.cost_amount !== null ? row.cost_amount : "Pendiente",
      row.cost_status === "validated" ? "Validado" : "Pendiente",
      row.cost_policy_version,
      row.cost_status === "validated" ? row.margin_amount : null
    ])
  );
}

export function toVehicleHistoryCsv(rows: VehicleHistoryEvent[]): string {
  return toCsv(
    OPERATIONAL_REPORT_HEADERS["vehicle-history"],
    rows.map((row) => [row.occurred_at, row.type, row.reference, row.description, row.status, row.actor, row.amount, row.currency])
  );
}

export function mergeVehicleHistoryEvents(groups: readonly (readonly VehicleHistoryEvent[])[]): VehicleHistoryEvent[] {
  const unique = new Map<string, VehicleHistoryEvent>();
  for (const event of groups.flat()) {
    if (!unique.has(event.id)) unique.set(event.id, event);
  }
  return [...unique.values()].sort((left, right) =>
    left.occurred_at.localeCompare(right.occurred_at) || left.type.localeCompare(right.type) || left.id.localeCompare(right.id)
  );
}

export function buildReportExportHref(path: string, filters: ReportFilters): string {
  const query = new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
  return query ? `${path}?${query}` : path;
}

function firstValue(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

function validDate(value: string | undefined): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? undefined : value;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseReportFilters(params: Record<string, string | string[] | undefined>): ReportFilters {
  const text = (key: "ncf" | "customer" | "vin" | "owner") => firstValue(params[key])?.slice(0, 120);
  const status = firstValue(params.status)?.slice(0, 40);
  const currency = firstValue(params.currency);
  const customerId = firstValue(params.customerId);
  const uuid = (key: "alliedDealerId" | "responsibleId" | "supplierId") => {
    const value = firstValue(params[key]);
    return value && UUID_RE.test(value) ? value : undefined;
  };
  const alliedDealerId = uuid("alliedDealerId");
  const responsibleId = uuid("responsibleId");
  const supplierId = uuid("supplierId");
  return {
    from: validDate(firstValue(params.from)),
    to: validDate(firstValue(params.to)),
    asOf: validDate(firstValue(params.asOf)),
    ...(status && status !== "all" ? { status } : {}),
    ...(currency === "DOP" || currency === "USD" ? { currency } : {}),
    ...(text("ncf") ? { ncf: text("ncf") } : {}),
    ...(text("customer") ? { customer: text("customer") } : {}),
    ...(customerId && UUID_RE.test(customerId) ? { customerId } : {}),
    ...(text("vin") ? { vin: text("vin") } : {}),
    ...(text("owner") ? { owner: text("owner") } : {}),
    ...(supplierId ? { supplierId } : {}),
    ...(alliedDealerId ? { alliedDealerId } : {}),
    ...(responsibleId ? { responsibleId } : {})
  };
}

export function parseStatusFilter<const Status extends string>(value: string | undefined, allowed: readonly Status[]): Status | undefined {
  return allowed.find((status) => status === value);
}

function moneyCents(value: number) {
  return Math.round(value * 100);
}

function fromCents(value: number) {
  return value / 100;
}

function appliedByReceivable(amortizations: readonly Pick<ReceivableAmortizationSource, "receivable_id" | "paid_amount">[]) {
  const applied = new Map<string, number>();
  for (const amortization of amortizations) {
    applied.set(amortization.receivable_id, (applied.get(amortization.receivable_id) ?? 0) + moneyCents(amortization.paid_amount));
  }
  return applied;
}

function receivableGroupId(receivable: ReceivableReportSource) {
  return receivable.customer_id ?? `unlinked:${receivable.id}`;
}

type AgingBucket = "age_current" | "age_1_30" | "age_31_60" | "age_61_90" | "age_over_90";

function agingBucket(daysPastDue: number): AgingBucket {
  if (daysPastDue <= 0) return "age_current";
  if (daysPastDue <= 30) return "age_1_30";
  if (daysPastDue <= 60) return "age_31_60";
  if (daysPastDue <= 90) return "age_61_90";
  return "age_over_90";
}

/**
 * Antigüedad de saldos contada desde el vencimiento de cada cuota: cada cuota pendiente
 * aporta su saldo (monto - aplicado) al tramo que le corresponde por días vencidos al corte.
 * Lo que la CxC debe y no está cubierto por cuotas (por ejemplo, una CxC sin plan de cuotas)
 * se mide desde el inicio de la CxC porque no tiene otra fecha de vencimiento.
 */
export function groupReceivablesAging(
  receivables: readonly ReceivableReportSource[],
  amortizations: readonly Pick<ReceivableAmortizationSource, "receivable_id" | "paid_amount" | "due_date" | "amount" | "status">[],
  asOf: string
): ReceivablesAgingRow[] {
  const appliedById = appliedByReceivable(amortizations);
  const installmentsById = new Map<string, typeof amortizations[number][]>();
  for (const amortization of amortizations) {
    const list = installmentsById.get(amortization.receivable_id) ?? [];
    list.push(amortization);
    installmentsById.set(amortization.receivable_id, list);
  }
  const cutoff = Date.parse(`${asOf}T00:00:00.000Z`);
  const groups = new Map<string, ReceivablesAgingRow>();

  for (const receivable of receivables) {
    const started = Date.parse(`${receivable.start_date}T00:00:00.000Z`);
    if (!Number.isFinite(cutoff) || !Number.isFinite(started) || started > cutoff) continue;
    const total = moneyCents(receivable.total);
    const applied = appliedById.get(receivable.id) ?? 0;
    const balance = total - applied;
    if (balance === 0) continue;

    const key = `${receivableGroupId(receivable)}:${receivable.currency}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        id: key,
        customer: receivable.customer,
        currency: receivable.currency,
        age_current: 0,
        age_1_30: 0,
        age_31_60: 0,
        age_61_90: 0,
        age_over_90: 0,
        total_amount: 0,
        applied_amount: 0,
        balance_amount: 0
      };
      groups.set(key, group);
    }

    const add = (bucket: AgingBucket, cents: number) => {
      group[bucket] = fromCents(moneyCents(group[bucket]) + cents);
      group.balance_amount = fromCents(moneyCents(group.balance_amount) + cents);
    };

    let covered = 0;
    for (const installment of installmentsById.get(receivable.id) ?? []) {
      if (installment.status !== "pending" && installment.status !== "overdue") continue;
      const remaining = moneyCents(installment.amount) - moneyCents(installment.paid_amount);
      if (remaining <= 0) continue;
      const due = Date.parse(`${installment.due_date}T00:00:00.000Z`);
      if (!Number.isFinite(due)) continue;
      add(agingBucket(Math.floor((cutoff - due) / 86_400_000)), remaining);
      covered += remaining;
    }
    const uncovered = balance - covered;
    if (uncovered > 0) add(agingBucket(Math.floor((cutoff - started) / 86_400_000)), uncovered);

    group.total_amount = fromCents(moneyCents(group.total_amount) + total);
    group.applied_amount = fromCents(moneyCents(group.applied_amount) + applied);
  }

  return [...groups.values()]
    .filter((group) => group.balance_amount !== 0)
    .sort((left, right) => left.customer.localeCompare(right.customer) || left.currency.localeCompare(right.currency));
}

export function summarizeReceivablesByClient(
  receivables: readonly ReceivableReportSource[],
  amortizations: readonly Pick<ReceivableAmortizationSource, "receivable_id" | "paid_amount">[]
): ReceivablesByClientRow[] {
  const appliedById = appliedByReceivable(amortizations);
  const groups = new Map<string, ReceivablesByClientRow>();

  for (const receivable of receivables) {
    const id = `${receivableGroupId(receivable)}:${receivable.currency}`;
    let group = groups.get(id);
    if (!group) {
      group = {
        id,
        customer: receivable.customer,
        currency: receivable.currency,
        total_amount: 0,
        applied_amount: 0,
        balance_amount: 0,
        document_count: 0
      };
      groups.set(id, group);
    }
    const total = moneyCents(receivable.total);
    const applied = appliedById.get(receivable.id) ?? 0;
    group.total_amount = fromCents(moneyCents(group.total_amount) + total);
    group.applied_amount = fromCents(moneyCents(group.applied_amount) + applied);
    group.balance_amount = fromCents(moneyCents(group.balance_amount) + total - applied);
    group.document_count += 1;
  }

  return [...groups.values()].sort((left, right) => left.customer.localeCompare(right.customer) || left.currency.localeCompare(right.currency));
}

export function mergeUniqueReceivablePayments(groups: readonly (readonly ReceivablePaymentSource[])[]): ReceivablePaymentSource[] {
  return [...new Map(groups.flat().map((payment) => [payment.id, payment])).values()];
}

function receivablesByOrder(receivables: readonly ReceivableReportSource[]) {
  const byOrder = new Map<string, ReceivableReportSource[]>();
  for (const receivable of receivables) {
    if (!receivable.sale_order_id) continue;
    const matches = byOrder.get(receivable.sale_order_id) ?? [];
    matches.push(receivable);
    byOrder.set(receivable.sale_order_id, matches);
  }
  return byOrder;
}

function paymentReceivable(
  payment: ReceivablePaymentSource,
  byId: ReadonlyMap<string, ReceivableReportSource>,
  byOrder: ReadonlyMap<string, readonly ReceivableReportSource[]>
) {
  if (payment.receivable_id) return byId.get(payment.receivable_id);
  const matches = payment.sale_order_id ? byOrder.get(payment.sale_order_id) : undefined;
  return matches?.find((receivable) => receivable.currency === payment.currency) ?? matches?.[0];
}

export function buildReceivablesStatementRows(input: {
  receivables: readonly ReceivableReportSource[];
  amortizations: readonly ReceivableAmortizationSource[];
  payments: readonly ReceivablePaymentSource[];
  invoices: readonly { order_id: string; invoice_no: string }[];
}): ReceivablesStatementRow[] {
  const invoiceByOrder = new Map(input.invoices.map((invoice) => [invoice.order_id, invoice.invoice_no]));
  const receivableById = new Map(input.receivables.map((receivable) => [receivable.id, receivable]));
  const receivableByOrder = receivablesByOrder(input.receivables);
  const amortizationsByReceivable = new Map<string, ReceivableAmortizationSource[]>();
  for (const amortization of input.amortizations) {
    const rows = amortizationsByReceivable.get(amortization.receivable_id) ?? [];
    rows.push(amortization);
    amortizationsByReceivable.set(amortization.receivable_id, rows);
  }
  const events: ReceivablesStatementRow[] = [];

  for (const receivable of input.receivables) {
    const invoiceNo = receivable.sale_order_id ? invoiceByOrder.get(receivable.sale_order_id) ?? "" : "";
    events.push({
      id: `receivable:${receivable.id}`, date: receivable.start_date, type: "receivable", customer: receivable.customer,
      invoice_no: invoiceNo, receivable_id: receivable.id, due_date: null, method: "", currency: receivable.currency,
      amount: receivable.total, debit_amount: receivable.total, credit_amount: 0, balance_amount: 0,
      status: receivable.status, application: "Saldo de factura"
    });
    for (const amortization of amortizationsByReceivable.get(receivable.id) ?? []) {
      events.push({
        id: `maturity:${amortization.id}`, date: amortization.due_date, type: "maturity", customer: receivable.customer,
        invoice_no: invoiceNo, receivable_id: receivable.id, due_date: amortization.due_date, method: "", currency: receivable.currency,
        amount: amortization.amount, debit_amount: 0, credit_amount: 0, balance_amount: 0,
        status: amortization.status, application: "Vencimiento programado"
      });
    }
  }

  for (const payment of mergeUniqueReceivablePayments([input.payments])) {
    const receivable = paymentReceivable(payment, receivableById, receivableByOrder);
    if (!receivable) continue;
    const isApplied = payment.record_status === "active" && Boolean(payment.receivable_id);
    const amount = fromCents(moneyCents(payment.amount) + moneyCents(payment.itbis_retained));
    events.push({
      id: `payment:${payment.id}`, date: payment.date, type: payment.receivable_id ? "payment" : "advance", customer: receivable.customer,
      invoice_no: receivable.sale_order_id ? invoiceByOrder.get(receivable.sale_order_id) ?? "" : "",
      receivable_id: receivable.id, due_date: null, method: payment.method, currency: payment.currency,
      amount, debit_amount: 0, credit_amount: isApplied ? amount : 0, balance_amount: 0,
      status: payment.record_status,
      application: payment.record_status !== "active" ? "Anulado" : isApplied ? "Aplicado a CxC" : "Anticipo no aplicado"
    });
  }

  const eventOrder = { receivable: 0, maturity: 1, payment: 2, advance: 2 };
  events.sort((left, right) => left.date.localeCompare(right.date) || eventOrder[left.type] - eventOrder[right.type] || left.id.localeCompare(right.id));
  const balanceByCurrency = new Map<string, number>();
  for (const event of events) {
    const balance = (balanceByCurrency.get(event.currency) ?? 0) + moneyCents(event.debit_amount) - moneyCents(event.credit_amount);
    balanceByCurrency.set(event.currency, balance);
    event.balance_amount = fromCents(balance);
  }
  return events;
}

export function splitInvoiceAmounts(subtotal: number, feeBreakdown: unknown): { netAmount: number | null; chargesAmount: number | null } {
  if (!Array.isArray(feeBreakdown) || feeBreakdown.length === 0 || !Number.isFinite(subtotal)) {
    return { netAmount: null, chargesAmount: null };
  }

  let chargesCents = 0;
  for (const entry of feeBreakdown) {
    if (!entry || typeof entry !== "object") return { netAmount: null, chargesAmount: null };
    const fee = entry as { amount?: unknown; mode?: unknown };
    const amount = Number(fee.amount);
    if (!Number.isFinite(amount) || !["additional", "informational", "included"].includes(String(fee.mode))) {
      return { netAmount: null, chargesAmount: null };
    }
    if (fee.mode === "additional") chargesCents += moneyCents(amount);
  }

  return {
    netAmount: fromCents(moneyCents(subtotal) - chargesCents),
    chargesAmount: fromCents(chargesCents)
  };
}

export function summarizeVehicleCosts(components: Array<{ base_amount: number; capitalization: string; validation_status: string }>): { amount: number | null; status: "validated" | "pending" } {
  const capitalized = components.filter((component) => component.capitalization === "capitalize");
  const validated = capitalized.filter((component) => component.validation_status === "validated");
  return {
    amount: validated.length ? fromCents(validated.reduce((sum, component) => sum + moneyCents(component.base_amount), 0)) : null,
    status: capitalized.length > 0 && validated.length === capitalized.length ? "validated" : "pending"
  };
}

export function daysOverdue(dueDate: string | null, balance: number | null, asOf: string): number {
  if (!dueDate || balance == null || moneyCents(balance) <= 0) return 0;
  const due = Date.parse(`${dueDate}T00:00:00.000Z`);
  const current = Date.parse(`${asOf}T00:00:00.000Z`);
  if (Number.isNaN(due) || Number.isNaN(current) || current <= due) return 0;
  return Math.floor((current - due) / 86_400_000);
}

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

function dayAfter(date: string) {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

async function readReportRows<T>(readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  // shortcut: the shared reader caps reports at 10,000 rows; move to server pagination if a dealer exceeds it.
  return readPaginatedRows(readPage);
}

export async function fetchSalesReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<SalesReportRow[]> {
  const invoices = await readReportRows((from, to) => {
    let query = supabase
      .from("invoices")
      .select("id, ncf, invoice_no, order_id, customer_name, salesperson_name, subtotal, itbis, total, currency, issue_date, status, fee_breakdown, sale_orders!invoices_order_id_fkey(order_no, sale_type, vehicles!sale_orders_same_dealer_vehicle_fkey(vin, source))")
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .order("id", { ascending: true });
    if (filters.from) query = query.gte("issue_date", filters.from);
    if (filters.to) query = query.lte("issue_date", filters.to);
    if (filters.status) query = query.eq("status", filters.status);
    if (filters.ncf) query = query.ilike("ncf", `%${filters.ncf}%`);
    if (filters.customer) query = query.ilike("customer_name", `%${filters.customer}%`);
    return query.range(from, to);
  });

  return invoices.map((invoice) => {
    const order = firstRelation(invoice.sale_orders);
    const vehicle = firstRelation(order?.vehicles);
    const amounts = splitInvoiceAmounts(invoice.subtotal, invoice.fee_breakdown);
    return {
      id: invoice.id,
      issue_date: invoice.issue_date,
      ncf: invoice.ncf,
      invoice_no: invoice.invoice_no,
      order_no: order?.order_no ?? "",
      vin: vehicle?.vin ?? "",
      customer: invoice.customer_name,
      origin: vehicle ? VEHICLE_SOURCE_LABELS[vehicle.source] ?? vehicle.source : "",
      modality: order?.sale_type === "cash" ? "Contado" : order?.sale_type === "financed" ? "Financiado" : "",
      seller: invoice.salesperson_name,
      currency: invoice.currency,
      net_amount: amounts.netAmount,
      charges_amount: amounts.chargesAmount,
      itbis_amount: invoice.itbis,
      total_amount: invoice.total,
      status: invoice.status
    };
  });
}

export async function fetchReceivablesReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReceivablesReportRow[]> {
  const status = parseStatusFilter(filters.status, RECEIVABLE_STATUSES);
  if (filters.status && !status) return [];
  const receivables = await readReportRows((from, to) => {
    let query = supabase
      .from("receivables")
      .select("id, customer_id, description, total, currency, status, start_date, next_due_date, sale_order_id, customers(full_name), sale_orders(order_no)")
      .eq("dealer_id", dealerId)
      .order("start_date", { ascending: false })
      .order("id", { ascending: true });
    if (filters.from) query = query.gte("start_date", filters.from);
    if (filters.to) query = query.lte("start_date", filters.to);
    if (filters.customerId) query = query.eq("customer_id", filters.customerId);
    if (filters.currency) query = query.eq("currency", filters.currency);
    if (status) query = query.eq("status", status);
    return query.range(from, to);
  });
  if (!receivables.length) return [];

  const receivableIds = receivables.map((row) => row.id);
  const amortizations = (await Promise.all(splitIntoChunks(receivableIds, 500).map((ids) => readReportRows((from, to) =>
    supabase.from("amortizations")
      .select("receivable_id, paid_amount")
      .eq("dealer_id", dealerId)
      .in("receivable_id", ids)
      .order("receivable_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  )))).flat();
  const appliedByReceivable = new Map<string, number>();
  for (const amortization of amortizations) {
    appliedByReceivable.set(amortization.receivable_id, (appliedByReceivable.get(amortization.receivable_id) ?? 0) + moneyCents(amortization.paid_amount));
  }

  const orderIds = [...new Set(receivables.map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)))];
  const invoices = orderIds.length
    ? (await Promise.all(splitIntoChunks(orderIds, 500).map((ids) => readReportRows((from, to) =>
      supabase.from("invoices")
        .select("order_id, invoice_no")
        .eq("dealer_id", dealerId)
        .in("order_id", ids)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to)
    )))).flat()
    : [];
  const invoiceByOrder = new Map<string, string>();
  for (const invoice of invoices) {
    if (invoice.order_id && !invoiceByOrder.has(invoice.order_id)) invoiceByOrder.set(invoice.order_id, invoice.invoice_no);
  }

  const asOf = new Date().toISOString().slice(0, 10);
  const rows = receivables.map((receivable) => {
    const customerRelation = firstRelation(receivable.customers);
    const customer = customerRelation?.full_name ?? receivable.description ?? "Consumidor final";
    const applied = fromCents(appliedByReceivable.get(receivable.id) ?? 0);
    const balance = fromCents(moneyCents(receivable.total) - moneyCents(applied));
    return {
      id: receivable.id,
      customer,
      invoice_no: receivable.sale_order_id ? invoiceByOrder.get(receivable.sale_order_id) ?? "" : "",
      debtor: receivable.description ?? customer,
      start_date: receivable.start_date,
      due_date: receivable.next_due_date,
      currency: receivable.currency,
      total_amount: receivable.total,
      applied_amount: applied,
      balance_amount: balance,
      days_overdue: daysOverdue(receivable.next_due_date, balance, asOf)
    };
  });

  if (!filters.customer) return rows;
  const customerFilter = filters.customer.toLocaleLowerCase();
  return rows.filter((row) => `${row.customer} ${row.debtor}`.toLocaleLowerCase().includes(customerFilter));
}

const RECEIPT_STATUSES = ["active", "voided"] as const;

export async function fetchReceivablesCustomerOptions(supabase: SupabaseClient, dealerId: string): Promise<Array<{ id: string; full_name: string }>> {
  return readReportRows((from, to) => supabase.from("customers")
    .select("id, full_name")
    .eq("dealer_id", dealerId)
    .order("full_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to));
}

async function fetchReceivableSources(
  supabase: SupabaseClient,
  dealerId: string,
  filters: ReportFilters,
  options: { ignoreStatus?: boolean; ignoreDateRange?: boolean; excludeCancelled?: boolean; asOf?: string } = {}
): Promise<ReceivableReportSource[]> {
  const status = options.ignoreStatus ? undefined : parseStatusFilter(filters.status, RECEIVABLE_STATUSES);
  if (!options.ignoreStatus && filters.status && !status) return [];
  const rows = await readReportRows((from, to) => {
    let query = supabase.from("receivables")
      .select("id, customer_id, description, total, currency, status, start_date, sale_order_id, customers!receivables_customer_id_fkey(full_name)")
      .eq("dealer_id", dealerId)
      .order("start_date", { ascending: true })
      .order("id", { ascending: true });
    if (filters.customerId) query = query.eq("customer_id", filters.customerId);
    if (filters.currency) query = query.eq("currency", filters.currency);
    if (!options.ignoreDateRange && filters.from) query = query.gte("start_date", filters.from);
    if (!options.ignoreDateRange && filters.to) query = query.lte("start_date", filters.to);
    if (options.asOf) query = query.lte("start_date", options.asOf);
    if (options.excludeCancelled) query = query.neq("status", "cancelled");
    if (status) query = query.eq("status", status);
    return query.range(from, to);
  });
  return rows.map((row) => ({
    id: row.id,
    customer_id: row.customer_id,
    customer: firstRelation(row.customers)?.full_name ?? row.description ?? "Consumidor final",
    description: row.description,
    start_date: row.start_date,
    total: row.total,
    currency: row.currency,
    status: row.status,
    sale_order_id: row.sale_order_id
  }));
}

async function fetchReceivableAmortizations(
  supabase: SupabaseClient,
  dealerId: string,
  receivableIds: readonly string[]
): Promise<ReceivableAmortizationSource[]> {
  const chunks = splitIntoChunks([...receivableIds], 500);
  return (await Promise.all(chunks.map((ids) => readReportRows((from, to) => supabase.from("amortizations")
    .select("id, receivable_id, due_date, amount, paid_amount, status")
    .eq("dealer_id", dealerId)
    .in("receivable_id", ids)
    .order("receivable_id", { ascending: true })
    .order("due_date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to))))).flat();
}

async function fetchReceivableInvoices(
  supabase: SupabaseClient,
  dealerId: string,
  orderIds: readonly string[]
): Promise<Array<{ order_id: string; invoice_no: string }>> {
  const chunks = splitIntoChunks([...orderIds], 500);
  const rows = (await Promise.all(chunks.map((ids) => readReportRows((from, to) => supabase.from("invoices")
    .select("order_id, invoice_no")
    .eq("dealer_id", dealerId)
    .in("order_id", ids)
    .order("created_at", { ascending: false })
    .order("id", { ascending: true })
    .range(from, to))))).flat();
  return rows.filter((row): row is typeof row & { order_id: string } => Boolean(row.order_id));
}

async function fetchReceivablePayments(
  supabase: SupabaseClient,
  dealerId: string,
  receivables: readonly ReceivableReportSource[],
  filters: ReportFilters,
  status?: typeof RECEIPT_STATUSES[number]
): Promise<ReceivablePaymentSource[]> {
  const receivableIds = [...new Set(receivables.map((row) => row.id))];
  const orderIds = [...new Set(receivables.map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)))];
  const readPayments = (ids: string[], relation: "receivable_id" | "sale_order_id") => readReportRows((from, to) => {
    let query = supabase.from("payments")
      .select("id, date, amount, itbis_retained, currency, method, note, record_status, receivable_id, sale_order_id")
      .eq("dealer_id", dealerId)
      .is("payable_id", null)
      .order("date", { ascending: true })
      .order("id", { ascending: true });
    query = relation === "receivable_id" ? query.in("receivable_id", ids) : query.in("sale_order_id", ids);
    if (filters.from) query = query.gte("date", filters.from);
    if (filters.to) query = query.lte("date", filters.to);
    if (filters.currency) query = query.eq("currency", filters.currency);
    if (status) query = query.eq("record_status", status);
    return query.range(from, to);
  });
  const groups = await Promise.all([
    ...splitIntoChunks(receivableIds, 500).map((ids) => readPayments(ids, "receivable_id")),
    ...splitIntoChunks(orderIds, 500).map((ids) => readPayments(ids, "sale_order_id"))
  ]);
  return mergeUniqueReceivablePayments(groups);
}

export async function fetchReceivablesAgingReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReceivablesAgingRow[]> {
  const asOf = filters.asOf ?? new Date().toISOString().slice(0, 10);
  const receivables = await fetchReceivableSources(supabase, dealerId, filters, { ignoreStatus: true, ignoreDateRange: true, excludeCancelled: true, asOf });
  const amortizations = await fetchReceivableAmortizations(supabase, dealerId, receivables.map((row) => row.id));
  return groupReceivablesAging(receivables, amortizations, asOf);
}

export async function fetchReceivablesStatementReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReceivablesStatementRow[]> {
  if (!filters.customerId) return [];
  const receivables = await fetchReceivableSources(supabase, dealerId, filters, { ignoreStatus: true, ignoreDateRange: true });
  if (!receivables.length) return [];
  const [amortizations, payments, invoices] = await Promise.all([
    fetchReceivableAmortizations(supabase, dealerId, receivables.map((row) => row.id)),
    fetchReceivablePayments(supabase, dealerId, receivables, { currency: filters.currency }),
    fetchReceivableInvoices(supabase, dealerId, receivables.map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)))
  ]);
  return buildReceivablesStatementRows({ receivables, amortizations, payments, invoices });
}

export async function fetchReceivablesReceiptsReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReceivablesReceiptRow[]> {
  const status = parseStatusFilter(filters.status, RECEIPT_STATUSES);
  if (filters.status && !status) return [];
  const receivables = await fetchReceivableSources(supabase, dealerId, filters, { ignoreStatus: true, ignoreDateRange: true });
  if (!receivables.length) return [];
  const [payments, invoices] = await Promise.all([
    fetchReceivablePayments(supabase, dealerId, receivables, filters, status),
    fetchReceivableInvoices(supabase, dealerId, receivables.map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)))
  ]);
  const receivableById = new Map(receivables.map((row) => [row.id, row]));
  const receivableByOrder = receivablesByOrder(receivables);
  const invoiceByOrder = new Map<string, string>();
  for (const invoice of invoices) {
    if (!invoiceByOrder.has(invoice.order_id)) invoiceByOrder.set(invoice.order_id, invoice.invoice_no);
  }
  return payments.flatMap((payment) => {
    const receivable = paymentReceivable(payment, receivableById, receivableByOrder);
    if (!receivable) return [];
    return [{
      id: payment.id,
      date: payment.date,
      customer: receivable.customer,
      invoice_no: receivable.sale_order_id ? invoiceByOrder.get(receivable.sale_order_id) ?? "" : "",
      receivable_id: receivable.id,
      method: payment.method,
      currency: payment.currency,
      amount: payment.amount,
      itbis_retained: payment.itbis_retained,
      status: payment.record_status,
      application: payment.record_status !== "active" ? "Anulado" : payment.receivable_id ? "Aplicado a CxC" : "Anticipo no aplicado"
    }];
  });
}

export async function fetchReceivablesByClientReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ReceivablesByClientRow[]> {
  const receivables = await fetchReceivableSources(supabase, dealerId, filters);
  const amortizations = await fetchReceivableAmortizations(supabase, dealerId, receivables.map((row) => row.id));
  return summarizeReceivablesByClient(receivables, amortizations);
}

export async function fetchOwnInventoryReport(supabase: SupabaseClient, adminSupabase: AdminSupabaseClient, dealerId: string, filters: ReportFilters): Promise<OwnInventoryReportRow[]> {
  const status = parseStatusFilter(filters.status, VEHICLE_STATUSES);
  if (filters.status && !status) return [];
  const consignedVehicles = await readReportRows((from, to) => supabase.from("consignments")
    .select("vehicle_id")
    .eq("dealer_id", dealerId)
    .order("vehicle_id", { ascending: true })
    .range(from, to));
  const consignedIds = new Set(consignedVehicles.map((row) => row.vehicle_id));

  const vehicles = await readReportRows((from, to) => {
    let query = adminSupabase.from("vehicles")
      .select("id, vin, stock_no, make, model, source, arrived_at, acquired_at, created_at, location, status, purchase_currency, purchase_price, branch_id")
      .eq("dealer_id", dealerId)
      .neq("source", "consignment")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
    query = status ? query.eq("status", status) : query.in("status", ACTIVE_VEHICLE_STATUSES);
    if (filters.vin) query = query.ilike("vin", `%${filters.vin}%`);
    return query.range(from, to);
  });
  const ownVehicles = vehicles.filter((vehicle) => !consignedIds.has(vehicle.id));
  if (!ownVehicles.length) return [];

  const vehicleIds = ownVehicles.map((vehicle) => vehicle.id);
  const components = (await Promise.all(splitIntoChunks(vehicleIds, 500).map((ids) => readReportRows((from, to) =>
    supabase.from("vehicle_cost_components")
      .select("vehicle_id, base_amount, capitalization, validation_status")
      .eq("dealer_id", dealerId)
      .eq("capitalization", "capitalize")
      .in("vehicle_id", ids)
      .order("vehicle_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)
  )))).flat();
  const componentsByVehicle = new Map<string, typeof components>();
  for (const component of components) {
    const list = componentsByVehicle.get(component.vehicle_id) ?? [];
    list.push(component);
    componentsByVehicle.set(component.vehicle_id, list);
  }

  const branchIds = [...new Set(ownVehicles.map((vehicle) => vehicle.branch_id).filter((id): id is string => Boolean(id)))];
  const branches = branchIds.length
    ? (await Promise.all(splitIntoChunks(branchIds, 500).map((ids) => readReportRows((from, to) =>
      supabase.from("branches")
        .select("id, name")
        .eq("dealer_id", dealerId)
        .in("id", ids)
        .order("id", { ascending: true })
        .range(from, to)
    )))).flat()
    : [];
  const branchById = new Map(branches.map((branch) => [branch.id, branch.name]));

  return ownVehicles.map((vehicle) => {
    const enteredAt = vehicle.arrived_at?.slice(0, 10) ?? vehicle.acquired_at ?? vehicle.created_at.slice(0, 10);
    const cost = summarizeVehicleCosts(componentsByVehicle.get(vehicle.id) ?? []);
    return {
      id: vehicle.id,
      vin: vehicle.vin,
      stock_no: vehicle.stock_no,
      make: vehicle.make,
      model: vehicle.model,
      source: VEHICLE_SOURCE_LABELS[vehicle.source] ?? vehicle.source,
      entered_at: enteredAt,
      location: vehicle.location ?? "",
      status: vehicle.status,
      currency: vehicle.purchase_currency,
      reference_purchase_price: vehicle.purchase_price,
      validated_cost_amount: cost.amount,
      cost_status: cost.status,
      branch: vehicle.branch_id ? branchById.get(vehicle.branch_id) ?? "" : ""
    };
  }).filter((row) => (!filters.from || row.entered_at >= filters.from) && (!filters.to || row.entered_at <= filters.to));
}

export async function fetchConsignmentsReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<ConsignmentReportRow[]> {
  const status = parseStatusFilter(filters.status, CONSIGNMENT_STATUSES);
  if (filters.status && !status) return [];
  const consignments = await readReportRows((from, to) => {
    let query = supabase.from("consignments")
      .select("id, owner_name, created_at, agreed_amount, agreed_currency, commission_amount, status, vehicles!consignments_vehicle_id_fkey(vin, list_price, list_currency)")
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: true });
    if (filters.from) query = query.gte("created_at", `${filters.from}T00:00:00.000Z`);
    if (filters.to) query = query.lt("created_at", dayAfter(filters.to));
    if (status) query = query.eq("status", status);
    if (filters.owner) query = query.ilike("owner_name", `%${filters.owner}%`);
    return query.range(from, to);
  });

  const consignmentIds = consignments.map((c) => c.id);
  const settlementByConsignment = new Map<string, { id: string; owner_amount: number }>();
  for (let i = 0; i < consignmentIds.length; i += 200) {
    const chunk = consignmentIds.slice(i, i + 200);
    const { data: settlements, error: settlementError } = await supabase
      .from("consignment_settlements")
      .select("id, consignment_id, owner_amount")
      .eq("dealer_id", dealerId)
      .neq("status", "void")
      .in("consignment_id", chunk);
    if (settlementError) throw new Error("No se pudieron leer las liquidaciones de consignación.");
    for (const s of settlements ?? []) {
      settlementByConsignment.set(s.consignment_id, { id: s.id, owner_amount: Number(s.owner_amount) });
    }
  }
  const settlementIds = [...settlementByConsignment.values()].map((s) => s.id);
  const paidBySettlement = new Map<string, number>();
  for (let i = 0; i < settlementIds.length; i += 200) {
    const chunk = settlementIds.slice(i, i + 200);
    const { data: payments, error: paymentError } = await supabase
      .from("consignment_settlement_payments")
      .select("settlement_id, amount")
      .eq("dealer_id", dealerId)
      .eq("status", "active")
      .in("settlement_id", chunk);
    if (paymentError) throw new Error("No se pudieron leer los pagos de consignación.");
    for (const p of payments ?? []) {
      paidBySettlement.set(p.settlement_id, (paidBySettlement.get(p.settlement_id) ?? 0) + Number(p.amount));
    }
  }

  const rows = consignments.map((consignment) => {
    const vehicle = firstRelation(consignment.vehicles);
    const settlement = settlementByConsignment.get(consignment.id);
    const ownerBalance = settlement
      ? Math.max(0, Math.round((settlement.owner_amount - (paidBySettlement.get(settlement.id) ?? 0)) * 100) / 100)
      : null;
    return {
      id: consignment.id,
      vin: vehicle?.vin ?? "",
      owner: consignment.owner_name,
      received_at: consignment.created_at.slice(0, 10),
      agreed_amount: consignment.agreed_amount,
      currency: consignment.agreed_currency,
      price_amount: vehicle?.list_price ?? null,
      price_currency: vehicle?.list_currency ?? consignment.agreed_currency,
      commission_amount: consignment.commission_amount,
      status: consignment.status,
      owner_balance_amount: ownerBalance
    };
  });

  if (!filters.vin) return rows;
  const vinFilter = filters.vin.toLocaleLowerCase();
  return rows.filter((row) => row.vin.toLocaleLowerCase().includes(vinFilter));
}

export async function fetchCostOfSalesReport(supabase: SupabaseClient, dealerId: string, filters: ReportFilters): Promise<CostOfSalesReportRow[]> {
  const status = parseStatusFilter(filters.status, ["validated", "pending"] as const);
  if (filters.status && !status) return [];

  const vehicleIds = filters.vin
    ? await readReportRows((from, to) => supabase.from("vehicles")
      .select("id")
      .eq("dealer_id", dealerId)
      .ilike("vin", `%${filters.vin}%`)
      .order("id", { ascending: true })
      .range(from, to)).then((vehicles) => vehicles.map((vehicle) => vehicle.id))
    : null;
  if (vehicleIds && vehicleIds.length === 0) return [];

  const chunks = vehicleIds ? splitIntoChunks(vehicleIds, 500) : [null];
  const rows = (await Promise.all(chunks.map((ids) => readReportRows((from, to) => {
    let query = supabase.from("sale_profitability")
      .select("id, cost_amount, cost_status, cost_policy_version, sale_kind, recognized_at, margin_amount, sale_order_id, invoice_id, vehicle_id, sale_orders!sale_profitability_order_fkey(order_no), invoices!sale_profitability_invoice_id_fkey(invoice_no), vehicles!sale_profitability_vehicle_fkey(vin)")
      .eq("dealer_id", dealerId)
      .order("recognized_at", { ascending: false })
      .order("id", { ascending: true });
    if (filters.from) query = query.gte("recognized_at", `${filters.from}T00:00:00.000Z`);
    if (filters.to) query = query.lt("recognized_at", dayAfter(filters.to));
    if (status) query = query.eq("cost_status", status);
    if (ids) query = query.in("vehicle_id", ids);
    return query.range(from, to);
  })))).flat();

  return rows.map((row) => ({
    id: row.id,
    vin: firstRelation(row.vehicles)?.vin ?? "",
    invoice_no: firstRelation(row.invoices)?.invoice_no ?? "",
    order_no: firstRelation(row.sale_orders)?.order_no ?? "",
    recognized_at: row.recognized_at,
    sale_kind: row.sale_kind,
    cost_amount: row.cost_status === "validated" ? row.cost_amount : null,
    cost_status: row.cost_status,
    cost_policy_version: row.cost_policy_version,
    margin_amount: row.cost_status === "validated" ? row.margin_amount : null
  }));
}

export function eventTimestamp(value: string): string {
  return value.length === 10 ? `${value}T12:00:00.000Z` : value;
}

export async function fetchVehicleHistoryReport(supabase: SupabaseClient, adminSupabase: AdminSupabaseClient, dealerId: string, filters: ReportFilters): Promise<VehicleHistoryEvent[]> {
  const vin = filters.vin?.trim();
  if (!vin) return [];

  const { data: vehicle, error: vehicleError } = await adminSupabase.from("vehicles")
    .select("id, vin, source, supplier_id, dealer_invoice_no, purchase_price, purchase_currency, acquired_at, arrived_at")
    .eq("dealer_id", dealerId)
    .eq("vin", vin.toUpperCase())
    .maybeSingle();
  if (vehicleError) throw new Error(vehicleError.message);
  if (!vehicle) return [];

  const orders = await readReportRows((from, to) => adminSupabase.from("sale_orders")
    .select("id, order_no, status, sale_date, created_at, total, sale_currency, salesperson_id")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicle.id)
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to));
  const orderIds = orders.map((order) => order.id);
  const orderChunks = splitIntoChunks(orderIds, 500);
  const [trackingEvents, vehicleCosts, costComponents, consignments, purchaseItems, profitabilityRows] = await Promise.all([
    readReportRows((from, to) => adminSupabase.from("vehicle_tracking_events")
      .select("id, stage, occurred_at, reference, notes, created_by")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("occurred_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)),
    readReportRows((from, to) => adminSupabase.from("vehicle_costs")
      .select("id, type, amount, currency, date, note, source_type, source_id")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)),
    readReportRows((from, to) => adminSupabase.from("vehicle_cost_components")
      .select("id, concept, amount, currency, capitalization, validation_status, incurred_at, document_ref, notes, source_type, source_id, created_by, created_at, validated_at, validated_by")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)),
    readReportRows((from, to) => adminSupabase.from("consignments")
      .select("id, owner_name, status, created_at, agreed_amount, agreed_currency, commission_amount, notes")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)),
    readReportRows((from, to) => adminSupabase.from("purchase_order_items")
      .select("id, purchase_order_id, amount, itbis, currency, description")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("purchase_order_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)),
    readReportRows((from, to) => adminSupabase.from("sale_profitability")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .order("id", { ascending: true })
      .range(from, to))
  ]);
  const purchaseOrderIds = [...new Set(purchaseItems.map((item) => item.purchase_order_id))];
  const purchaseOrderChunks = splitIntoChunks(purchaseOrderIds, 500);
  const profitabilityIds = profitabilityRows.map((row) => row.id);
  const profitabilityChunks = splitIntoChunks(profitabilityIds, 500);

  const [invoices, receivables, purchaseOrders, saleDocuments, supplierDocuments, adjustments] = await Promise.all([
    Promise.all(orderChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("invoices")
    .select("id, order_id, invoice_no, issue_date, status, total, currency, salesperson_name")
    .eq("dealer_id", dealerId)
    .in("order_id", ids)
    .order("issue_date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to)))).then((groups) => groups.flat()),
    Promise.all(orderChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("receivables")
    .select("id, sale_order_id, description, status, start_date, total, currency")
    .eq("dealer_id", dealerId)
    .in("sale_order_id", ids)
    .order("start_date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to)))).then((groups) => groups.flat()),
    Promise.all(purchaseOrderChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("purchase_orders")
      .select("id, po_no, supplier_id, status, placed_at, received_at, notes, created_at")
      .eq("dealer_id", dealerId)
      .in("id", ids)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)))).then((groups) => groups.flat()),
    Promise.all(orderChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("documents")
      .select("id, sale_order_id, name, category, uploaded_by, created_at")
      .eq("dealer_id", dealerId)
      .in("sale_order_id", ids)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)))).then((groups) => groups.flat()),
    Promise.all(purchaseOrderChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("supplier_tax_documents")
      .select("id, purchase_order_id, supplier_name, ncf, issue_date, ecf_status, record_status, created_by")
      .eq("dealer_id", dealerId)
      .in("purchase_order_id", ids)
      .order("issue_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)))).then((groups) => groups.flat()),
    Promise.all(profitabilityChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("sale_profitability_adjustments")
      .select("id, profitability_id, amount, reason, created_by, created_at")
      .eq("dealer_id", dealerId)
      .in("profitability_id", ids)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)))).then((groups) => groups.flat())
  ]);

  const receivableIds = receivables.map((receivable) => receivable.id);
  const receivableChunks = splitIntoChunks(receivableIds, 500);
  const amortizations = (await Promise.all(receivableChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("amortizations")
    .select("id, receivable_id, amount, paid_amount, currency, due_date, paid_at, status")
    .eq("dealer_id", dealerId)
    .in("receivable_id", ids)
    .order("due_date", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to))))).flat();

  const supplierDocumentIds = supplierDocuments.map((document) => document.id);
  const supplierDocumentChunks = splitIntoChunks(supplierDocumentIds, 500);
  const supplierDocumentPayments = (await Promise.all(supplierDocumentChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("supplier_tax_document_payments")
    .select("id, document_id, payment_id, paid_at, amount_paid, record_status, created_by")
    .eq("dealer_id", dealerId)
    .in("document_id", ids)
    .order("paid_at", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to))))).flat();
  const supplierPaymentIds = [...new Set(supplierDocumentPayments.map((payment) => payment.payment_id).filter((id): id is string => Boolean(id)))];

  const paymentQueries = [
    ...orderChunks.map((ids) => () => readReportRows((from, to) => adminSupabase.from("payments")
      .select("id, sale_order_id, receivable_id, date, amount, currency, method, note, record_status, created_by")
      .eq("dealer_id", dealerId)
      .in("sale_order_id", ids)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to))),
    ...receivableChunks.map((ids) => () => readReportRows((from, to) => adminSupabase.from("payments")
      .select("id, sale_order_id, receivable_id, date, amount, currency, method, note, record_status, created_by")
      .eq("dealer_id", dealerId)
      .in("receivable_id", ids)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to))),
    ...splitIntoChunks(supplierPaymentIds, 500).map((ids) => () => readReportRows((from, to) => adminSupabase.from("payments")
      .select("id, sale_order_id, receivable_id, date, amount, currency, method, note, record_status, created_by")
      .eq("dealer_id", dealerId)
      .in("id", ids)
      .order("date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)))
  ];
  const paymentsById = new Map((await Promise.all(paymentQueries.map((read) => read()))).flat().map((payment) => [payment.id, payment]));
  const payments = [...paymentsById.values()];

  const supplierByIdIds = [...new Set([vehicle.supplier_id, ...purchaseOrders.map((order) => order.supplier_id)].filter((id): id is string => Boolean(id)))];
  const suppliers = (await Promise.all(splitIntoChunks(supplierByIdIds, 500).map((ids) => readReportRows((from, to) => adminSupabase.from("suppliers")
    .select("id, name")
    .eq("dealer_id", dealerId)
    .in("id", ids)
    .order("id", { ascending: true })
    .range(from, to))))).flat();
  const supplierById = new Map(suppliers.map((supplier) => [supplier.id, supplier.name]));
  const purchaseOrderById = new Map(purchaseOrders.map((order) => [order.id, order]));
  const itemsByPurchaseOrder = new Map<string, typeof purchaseItems>();
  for (const item of purchaseItems) {
    const rows = itemsByPurchaseOrder.get(item.purchase_order_id) ?? [];
    rows.push(item);
    itemsByPurchaseOrder.set(item.purchase_order_id, rows);
  }
  const supplierDocumentById = new Map(supplierDocuments.map((document) => [document.id, document]));
  const supplierPaymentEventByPaymentId = new Map(supplierDocumentPayments
    .filter((payment): payment is typeof payment & { payment_id: string } => Boolean(payment.payment_id))
    .map((payment) => [payment.payment_id, payment]));
  const coreSupplierPaymentIds = new Set(payments.map((payment) => payment.id));
  const unlinkedSupplierPayments = supplierDocumentPayments.filter((payment) => !payment.payment_id || !coreSupplierPaymentIds.has(payment.payment_id));
  const adjustmentActorIds = adjustments.map((adjustment) => adjustment.created_by);

  const sourceReferences = new Map<string, string>();
  sourceReferences.set(vehicle.id, vehicle.vin);
  for (const order of orders) sourceReferences.set(order.id, order.order_no);
  for (const invoice of invoices) sourceReferences.set(invoice.id, invoice.invoice_no);
  for (const purchaseOrder of purchaseOrders) sourceReferences.set(purchaseOrder.id, purchaseOrder.po_no);
  for (const item of purchaseItems) sourceReferences.set(item.id, `Partida · ${purchaseOrderById.get(item.purchase_order_id)?.po_no ?? item.purchase_order_id.slice(0, 8)}`);
  for (const event of trackingEvents) sourceReferences.set(event.id, event.reference ?? String(event.stage));
  for (const cost of vehicleCosts) {
    sourceReferences.set(cost.id, cost.type);
    if (cost.source_id && !sourceReferences.has(cost.source_id)) sourceReferences.set(cost.source_id, `${cost.type} · ${cost.source_type}`);
  }
  for (const component of costComponents) {
    sourceReferences.set(component.id, component.document_ref ?? String(component.concept));
    if (component.source_id && !sourceReferences.has(component.source_id)) sourceReferences.set(component.source_id, component.document_ref ?? String(component.concept));
  }
  for (const consignment of consignments) sourceReferences.set(consignment.id, consignment.owner_name);
  for (const document of saleDocuments) sourceReferences.set(document.id, document.name);
  for (const document of supplierDocuments) sourceReferences.set(document.id, document.ncf);
  for (const payment of supplierDocumentPayments) sourceReferences.set(payment.id, supplierDocumentById.get(payment.document_id)?.ncf ?? `Pago proveedor · ${payment.id.slice(0, 8)}`);
  for (const row of profitabilityRows) sourceReferences.set(row.id, `Rentabilidad · ${row.id.slice(0, 8)}`);
  for (const adjustment of adjustments) sourceReferences.set(adjustment.id, adjustment.reason);
  for (const payment of payments) {
    const supplierEvent = supplierPaymentEventByPaymentId.get(payment.id);
    sourceReferences.set(payment.id, supplierEvent
      ? `Pago proveedor · ${supplierDocumentById.get(supplierEvent.document_id)?.ncf ?? payment.id.slice(0, 8)}`
      : `${payment.method} · ${payment.id.slice(0, 8)}`);
  }
  for (const receivable of receivables) sourceReferences.set(receivable.id, receivable.description ?? `CxC · ${receivable.id.slice(0, 8)}`);
  for (const amortization of amortizations) sourceReferences.set(amortization.id, `Amortización · ${amortization.due_date}`);

  const sourceChunks = splitIntoChunks([...sourceReferences.keys()], 500);
  const journalEntries = sourceChunks.length
    ? (await Promise.all(sourceChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("journal_entries")
      .select("id, entry_no, entry_date, description, status, source_type, source_id, created_by, posted_by")
      .eq("dealer_id", dealerId)
      .in("status", ["posted", "reversed"])
      .in("source_id", ids)
      .order("entry_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to))))).flat()
    : [];
  const entryIds = journalEntries.map((entry) => entry.id);
  const entryChunks = splitIntoChunks(entryIds, 500);
  const journalLines = (await Promise.all(entryChunks.map((ids) => readReportRows((from, to) => adminSupabase.from("journal_lines")
    .select("entry_id, base_debit")
    .eq("dealer_id", dealerId)
    .in("entry_id", ids)
    .order("entry_id", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to))))).flat();
  const baseDebits = new Map<string, number>();
  for (const line of journalLines) {
    baseDebits.set(line.entry_id, (baseDebits.get(line.entry_id) ?? 0) + moneyCents(line.base_debit));
  }

  const firstPurchaseOrder = [...purchaseOrders].sort((left, right) =>
    (left.placed_at ?? left.created_at).localeCompare(right.placed_at ?? right.created_at) || left.id.localeCompare(right.id)
  )[0] ?? null;
  const acquisitionTracking = trackingEvents.find((event) => event.stage === "acquisition") ?? null;
  const acquisitionAt = acquisitionTracking?.occurred_at ?? vehicle.acquired_at;
  const purchasePriceOrderId = !acquisitionAt && vehicle.purchase_price != null ? firstPurchaseOrder?.id : null;
  const acquisitionSupplierId = vehicle.supplier_id ?? firstPurchaseOrder?.supplier_id ?? null;
  const acquisitionSupplierName = acquisitionSupplierId ? supplierById.get(acquisitionSupplierId) : null;
  const acquisitionDescription = [
    `Origen: ${VEHICLE_SOURCE_LABELS[vehicle.source] ?? vehicle.source}`,
    acquisitionSupplierName ? `Proveedor: ${acquisitionSupplierName}` : null,
    acquisitionTracking?.notes
  ].filter(Boolean).join(" · ");

  const actorIds = [...new Set([
    ...orders.map((order) => order.salesperson_id),
    ...payments.map((payment) => payment.created_by),
    ...journalEntries.flatMap((entry) => [entry.posted_by, entry.created_by]),
    ...trackingEvents.map((event) => event.created_by),
    ...costComponents.flatMap((component) => [component.created_by, component.validated_by]),
    ...saleDocuments.map((document) => document.uploaded_by),
    ...supplierDocuments.map((document) => document.created_by),
    ...unlinkedSupplierPayments.map((payment) => payment.created_by),
    ...adjustmentActorIds
  ].filter((id): id is string => Boolean(id)))];
  const profiles = actorIds.length
    ? (await Promise.all(splitIntoChunks(actorIds, 500).map((ids) => readReportRows((from, to) => adminSupabase.from("profiles")
      .select("id, full_name")
      .eq("dealer_id", dealerId)
      .in("id", ids)
      .order("id", { ascending: true })
      .range(from, to))))).flat()
    : [];
  const actorById = new Map(profiles.map((profile) => [profile.id, profile.full_name]));

  const events = mergeVehicleHistoryEvents([
    acquisitionAt ? [{
      id: `acquisition:${vehicle.id}`,
      occurred_at: eventTimestamp(acquisitionAt),
      type: "Adquisición",
      reference: acquisitionTracking?.reference ?? firstPurchaseOrder?.po_no ?? vehicle.dealer_invoice_no ?? vehicle.vin,
      description: acquisitionDescription || null,
      status: null,
      actor: acquisitionTracking?.created_by ? actorById.get(acquisitionTracking.created_by) ?? null : null,
      amount: vehicle.purchase_price,
      currency: vehicle.purchase_price == null ? null : vehicle.purchase_currency
    }] : [],
    purchaseOrders.flatMap((order) => {
      const items = itemsByPurchaseOrder.get(order.id) ?? [];
      const itemCurrencies = new Set(items.map((item) => item.currency));
      const itemAmount = vehicle.purchase_price == null && itemCurrencies.size === 1
        ? fromCents(items.reduce((sum, item) => sum + moneyCents(item.amount) + moneyCents(item.itbis), 0))
        : null;
      const amount = order.id === purchasePriceOrderId ? vehicle.purchase_price : itemAmount;
      const currency = order.id === purchasePriceOrderId ? vehicle.purchase_currency : itemAmount == null ? null : items[0]?.currency ?? null;
      const supplier = order.supplier_id ? supplierById.get(order.supplier_id) : null;
      const description = [
        `Origen: ${VEHICLE_SOURCE_LABELS[vehicle.source] ?? vehicle.source}`,
        supplier ? `Proveedor: ${supplier}` : null,
        [...new Set(items.map((item) => item.description).filter((value): value is string => Boolean(value)))].join(", ") || null,
        order.id === purchasePriceOrderId ? "Precio de compra registrado en la unidad" : itemAmount != null ? "Partidas ligadas a esta unidad" : null,
        order.notes
      ].filter(Boolean).join(" · ") || null;
      const rows: VehicleHistoryEvent[] = [{
        id: `purchase-order:${order.id}`,
        occurred_at: eventTimestamp(order.placed_at ?? order.created_at),
        type: "Orden de compra",
        reference: order.po_no,
        description,
        status: order.status,
        actor: null,
        amount,
        currency
      }];
      if (order.received_at) rows.push({
        id: `purchase-receipt:${order.id}`,
        occurred_at: eventTimestamp(order.received_at),
        type: "Recepción de compra",
        reference: order.po_no,
        description: supplier ? `Proveedor: ${supplier}` : null,
        status: order.status,
        actor: null,
        amount: null,
        currency: null
      });
      return rows;
    }),
    trackingEvents.filter((event) => event.stage !== "acquisition").map((event) => ({
      id: `tracking:${event.id}`,
      occurred_at: eventTimestamp(event.occurred_at),
      type: VEHICLE_TRACKING_LABELS[event.stage as keyof typeof VEHICLE_TRACKING_LABELS] ?? String(event.stage),
      reference: event.reference ?? vehicle.vin,
      description: event.notes,
      status: null,
      actor: event.created_by ? actorById.get(event.created_by) ?? null : null,
      amount: null,
      currency: null
    })),
    !trackingEvents.some((event) => event.stage === "arrival") && vehicle.arrived_at ? [{
      id: `arrival:${vehicle.id}`,
      occurred_at: eventTimestamp(vehicle.arrived_at),
      type: "Llegada al dealer",
      reference: vehicle.vin,
      description: null,
      status: null,
      actor: null,
      amount: null,
      currency: null
    }] : [],
    vehicleCosts.map((cost) => ({
      id: `vehicle-cost:${cost.id}`,
      occurred_at: eventTimestamp(cost.date),
      type: "Costo operativo",
      reference: cost.type,
      description: cost.note,
      status: null,
      actor: null,
      amount: cost.amount,
      currency: cost.currency
    })),
    costComponents.flatMap((component) => {
      const reference = component.document_ref ?? `${component.concept} · ${component.id.slice(0, 8)}`;
      const rows: VehicleHistoryEvent[] = [{
        id: `cost-component:${component.id}`,
        occurred_at: eventTimestamp(component.incurred_at),
        type: `Componente de costo · ${component.concept}`,
        reference,
        description: [component.capitalization, component.notes].filter(Boolean).join(" · ") || null,
        status: component.validation_status,
        actor: component.created_by ? actorById.get(component.created_by) ?? null : null,
        amount: component.amount,
        currency: component.currency
      }];
      if (component.validated_at) rows.push({
        id: `cost-validation:${component.id}`,
        occurred_at: eventTimestamp(component.validated_at),
        type: "Validación de costo",
        reference,
        description: String(component.concept),
        status: "validated",
        actor: component.validated_by ? actorById.get(component.validated_by) ?? null : null,
        amount: null,
        currency: null
      });
      return rows;
    }),
    consignments.map((consignment) => ({
      id: `consignment:${consignment.id}`,
      occurred_at: eventTimestamp(consignment.created_at),
      type: "Consignación",
      reference: `Consignación · ${consignment.id.slice(0, 8)}`,
      description: [
        `Propietario: ${consignment.owner_name}`,
        consignment.commission_amount == null ? null : `Comisión registrada: ${consignment.commission_amount}`,
        consignment.notes
      ].filter(Boolean).join(" · ") || null,
      status: consignment.status,
      actor: null,
      amount: consignment.agreed_amount,
      currency: consignment.agreed_amount == null ? null : consignment.agreed_currency
    })),
    saleDocuments.map((document) => ({
      id: `sale-document:${document.id}`,
      occurred_at: eventTimestamp(document.created_at),
      type: "Documento de venta",
      reference: document.name,
      description: document.category ? `Categoría: ${document.category}` : null,
      status: null,
      actor: document.uploaded_by ? actorById.get(document.uploaded_by) ?? null : null,
      amount: null,
      currency: null
    })),
    supplierDocuments.map((document) => ({
      id: `supplier-document:${document.id}`,
      occurred_at: eventTimestamp(document.issue_date),
      type: "Documento de compra",
      reference: document.ncf,
      description: `Proveedor: ${document.supplier_name} · e-CF: ${document.ecf_status}`,
      status: document.record_status,
      actor: document.created_by ? actorById.get(document.created_by) ?? null : null,
      amount: null,
      currency: null
    })),
    payments.map((payment) => {
      const supplierEvent = supplierPaymentEventByPaymentId.get(payment.id);
      const supplierDocument = supplierEvent ? supplierDocumentById.get(supplierEvent.document_id) : null;
      return {
        id: `payment:${payment.id}`,
        occurred_at: eventTimestamp(payment.date),
        type: supplierEvent ? "Pago a proveedor" : "Pago",
        reference: supplierDocument?.ncf ?? `${payment.method} · ${payment.id.slice(0, 8)}`,
        description: supplierDocument ? `Documento de compra · ${supplierDocument.supplier_name}` : payment.note,
        status: payment.record_status,
        actor: payment.created_by ? actorById.get(payment.created_by) ?? null : null,
        amount: payment.amount,
        currency: payment.currency
      };
    }),
    unlinkedSupplierPayments.map((payment) => {
      const document = supplierDocumentById.get(payment.document_id);
      return {
        id: `supplier-document-payment:${payment.id}`,
        occurred_at: eventTimestamp(payment.paid_at),
        type: "Pago de documento de compra",
        reference: document?.ncf ?? `Pago · ${payment.id.slice(0, 8)}`,
        description: "La moneda no está registrada en el evento de pago fiscal.",
        status: payment.record_status,
        actor: payment.created_by ? actorById.get(payment.created_by) ?? null : null,
        amount: payment.amount_paid,
        currency: null
      };
    }),
    orders.map((order) => ({
      id: `order:${order.id}`,
      occurred_at: eventTimestamp(order.sale_date ?? order.created_at),
      type: "Orden de venta",
      reference: order.order_no,
      description: null,
      status: order.status,
      actor: order.salesperson_id ? actorById.get(order.salesperson_id) ?? null : null,
      amount: order.total,
      currency: order.sale_currency
    })),
    invoices.map((invoice) => ({
      id: `invoice:${invoice.id}`,
      occurred_at: eventTimestamp(invoice.issue_date),
      type: "Factura",
      reference: invoice.invoice_no,
      description: null,
      status: invoice.status,
      actor: invoice.salesperson_name,
      amount: invoice.total,
      currency: invoice.currency
    })),
    receivables.map((receivable) => ({
      id: `receivable:${receivable.id}`,
      occurred_at: eventTimestamp(receivable.start_date),
      type: "Cuenta por cobrar",
      reference: receivable.description ?? `CxC · ${receivable.id.slice(0, 8)}`,
      description: null,
      status: receivable.status,
      actor: null,
      amount: receivable.total,
      currency: receivable.currency
    })),
    amortizations.map((amortization) => ({
      id: `amortization:${amortization.id}`,
      occurred_at: eventTimestamp(amortization.paid_at ?? amortization.due_date),
      type: "Amortización",
      reference: `Vencimiento · ${amortization.due_date}`,
      description: null,
      status: amortization.status,
      actor: null,
      amount: amortization.paid_at ? amortization.paid_amount : amortization.amount,
      currency: amortization.currency
    })),
    adjustments.map((adjustment) => ({
      id: `profitability-adjustment:${adjustment.id}`,
      occurred_at: eventTimestamp(adjustment.created_at),
      type: "Ajuste de rentabilidad",
      reference: `Ajuste · ${adjustment.id.slice(0, 8)}`,
      description: adjustment.reason,
      status: null,
      actor: adjustment.created_by ? actorById.get(adjustment.created_by) ?? null : null,
      amount: adjustment.amount,
      currency: null
    })),
    journalEntries.map((entry) => {
      const sourceReference = entry.source_id ? sourceReferences.get(entry.source_id) : undefined;
      return {
        id: `journal:${entry.id}`,
        occurred_at: eventTimestamp(entry.entry_date),
        type: entry.source_type ? `Asiento contable · ${entry.source_type}` : "Asiento contable",
        reference: `#${entry.entry_no} · ${sourceReference ?? entry.description}`,
        description: entry.description,
        status: entry.status,
        actor: (entry.posted_by && actorById.get(entry.posted_by)) || (entry.created_by ? actorById.get(entry.created_by) ?? null : null),
        amount: baseDebits.has(entry.id) ? fromCents(baseDebits.get(entry.id)!) : null,
        currency: baseDebits.has(entry.id) ? "DOP" : null
      };
    })
  ]);

  return events.filter((event) => {
    const date = event.occurred_at.slice(0, 10);
    return (!filters.from || date >= filters.from) && (!filters.to || date <= filters.to);
  });
}
