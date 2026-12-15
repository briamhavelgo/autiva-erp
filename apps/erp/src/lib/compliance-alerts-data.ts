import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { buildCashReportAlerts, buildKycAlerts, type CashPayment, type KycAlertProfile } from "@/lib/compliance-alerts";
import { configFromRow, REVIEW_SOON_DAYS } from "@/lib/kyc";
import type { DailyAlert } from "@/lib/time-alerts";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Cuántos días atrás se buscan cobros en efectivo nuevos. Los demás cobros de esas operaciones se leen completos. */
export const CASH_LOOKBACK_DAYS = 14;

/** PostgREST limita el largo de la URL: las listas de ids se consultan por partes. */
const CHUNK = 100;

function chunks<T>(items: readonly T[], size = CHUNK): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += size) out.push(items.slice(index, index + size));
  return out;
}

function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

interface PaymentRow {
  id: string;
  amount: number;
  currency: string;
  sale_order_id: string | null;
  receivable_id: string | null;
}

/**
 * Cobros en efectivo de los clientes agrupados por operación (orden de venta). Solo se revisan las operaciones que
 * recibieron efectivo en los últimos días, pero de cada una se suma todo el efectivo: el umbral aplica al total.
 */
async function loadCashPayments(admin: AdminClient, dealerId: string, date: string): Promise<CashPayment[]> {
  const { data: recent, error: recentError } = await admin
    .from("payments")
    .select("id, amount, currency, sale_order_id, receivable_id")
    .eq("dealer_id", dealerId)
    .eq("method", "cash")
    .eq("record_status", "active")
    .is("payable_id", null)
    .gte("date", shiftDate(date, -CASH_LOOKBACK_DAYS))
    .lte("date", date);
  if (recentError) throw new Error(recentError.message);

  const recentReceivableIds = [...new Set((recent ?? []).map((row) => row.receivable_id).filter((id): id is string => Boolean(id)))];
  const orderIds = new Set((recent ?? []).map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)));
  for (const part of chunks(recentReceivableIds)) {
    const { data, error } = await admin.from("receivables").select("id, sale_order_id").eq("dealer_id", dealerId).in("id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) if (row.sale_order_id) orderIds.add(row.sale_order_id);
  }
  if (orderIds.size === 0) return [];

  const orderList = [...orderIds];
  const orders = new Map<string, { orderNo: string; customerId: string | null; rate: number | null }>();
  for (const part of chunks(orderList)) {
    const { data, error } = await admin.from("sale_orders").select("id, order_no, customer_id, exchange_rate").eq("dealer_id", dealerId).in("id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      // En pesos por dólar. Un valor de 1 o menos no es un tipo de cambio utilizable.
      const rate = row.exchange_rate != null && Number(row.exchange_rate) > 1 ? Number(row.exchange_rate) : null;
      orders.set(row.id, { orderNo: row.order_no, customerId: row.customer_id, rate });
    }
  }

  const receivableToOrder = new Map<string, string>();
  for (const part of chunks(orderList)) {
    const { data, error } = await admin.from("receivables").select("id, sale_order_id").eq("dealer_id", dealerId).in("sale_order_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) if (row.sale_order_id) receivableToOrder.set(row.id, row.sale_order_id);
  }

  const payments = new Map<string, PaymentRow>();
  const base = () =>
    admin
      .from("payments")
      .select("id, amount, currency, sale_order_id, receivable_id")
      .eq("dealer_id", dealerId)
      .eq("method", "cash")
      .eq("record_status", "active")
      .is("payable_id", null)
      // Un cobro con fecha futura todavía no se ha recibido: no cuenta para el umbral de hoy.
      .lte("date", date);
  for (const part of chunks(orderList)) {
    const { data, error } = await base().in("sale_order_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) payments.set(row.id, row);
  }
  for (const part of chunks([...receivableToOrder.keys()])) {
    const { data, error } = await base().in("receivable_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) payments.set(row.id, row);
  }

  const customerIds = [...new Set([...orders.values()].map((order) => order.customerId).filter((id): id is string => Boolean(id)))];
  const names = await loadCustomerNames(admin, dealerId, customerIds);

  const result: CashPayment[] = [];
  for (const payment of payments.values()) {
    const orderId = payment.sale_order_id ?? (payment.receivable_id ? receivableToOrder.get(payment.receivable_id) : undefined);
    const order = orderId ? orders.get(orderId) : undefined;
    if (!orderId || !order) continue;
    result.push({
      actKey: orderId,
      orderNo: order.orderNo,
      customerName: (order.customerId ? names.get(order.customerId) : null) ?? "El cliente",
      currency: payment.currency,
      amount: Number(payment.amount),
      // El tipo de cambio del cobro no sirve: en pesos queda en 1. Se usa el de la orden.
      exchangeRate: order.rate
    });
  }
  return result;
}

async function loadCustomerNames(admin: AdminClient, dealerId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const part of chunks(ids)) {
    const { data, error } = await admin.from("customers").select("id, full_name").eq("dealer_id", dealerId).in("id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) names.set(row.id, row.full_name);
  }
  return names;
}

async function loadKycProfiles(admin: AdminClient, dealerId: string, date: string): Promise<KycAlertProfile[]> {
  const soonLimit = shiftDate(date, REVIEW_SOON_DAYS);
  const { data, error } = await admin
    .from("customer_kyc_profiles")
    .select("customer_id, next_review_on, is_pep, pep_approved_at")
    .eq("dealer_id", dealerId)
    .or(`next_review_on.lte.${soonLimit},and(is_pep.eq.true,pep_approved_at.is.null)`);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const names = await loadCustomerNames(admin, dealerId, rows.map((row) => row.customer_id));
  return rows.map((row) => ({
    customerId: row.customer_id,
    customerName: names.get(row.customer_id) ?? "Cliente",
    nextReviewOn: row.next_review_on,
    isPep: row.is_pep,
    pepApproved: Boolean(row.pep_approved_at)
  }));
}

/** Alertas de cumplimiento de un concesionario: efectivo desde el umbral y fichas por revisar. */
export async function collectComplianceAlerts(admin: AdminClient, dealerId: string, date: string): Promise<DailyAlert[]> {
  const { data: settings, error } = await admin.from("dealer_compliance_settings").select("*").eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error(error.message);
  const config = configFromRow(settings);

  const [payments, profiles] = await Promise.all([loadCashPayments(admin, dealerId, date), loadKycProfiles(admin, dealerId, date)]);
  return [...buildCashReportAlerts(payments, config, date), ...buildKycAlerts(profiles, date)];
}
