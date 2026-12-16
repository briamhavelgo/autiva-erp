import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { buildCashReportAlerts, buildKycAlerts, buildProsecutorAlerts, buildRosAlerts, type CashPayment, type KycAlertProfile } from "@/lib/compliance-alerts";
import { chunks } from "@/lib/chunks";
import { buildEnhancedCashCases, buildEnhancedDiligenceAlerts, type DiligenceProfile, type EnhancedCashCase } from "@/lib/enhanced-diligence";
import { configFromRow, REVIEW_SOON_DAYS } from "@/lib/kyc";
import type { CashReportRecord } from "@/lib/compliance-panel";
import { countPendingProsecutorNotices, loadOpenSuspicionDates } from "@/lib/suspicious-cases-data";
import { holidayDates } from "@/lib/holidays";
import { buildTrainingAlerts, TRAINING_REMINDER_FROM_MONTH } from "@/lib/compliance-training";
import { loadTrainingStatus } from "@/lib/compliance-training-data";
import { loadHolidayRows } from "@/lib/holidays-data";
import type { DailyAlert } from "@/lib/time-alerts";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Cuántos días atrás se buscan cobros en efectivo nuevos. Los demás cobros de esas operaciones se leen completos. */
export const CASH_LOOKBACK_DAYS = 14;

/** Las alertas del cron y el panel de cumplimiento buscan efectivo nuevo en ventanas distintas. */
export interface CashLookup {
  lookbackDays?: number;
}

const PAGE_SIZE = 1000;

export function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

interface PaymentRow {
  id: string;
  date: string;
  amount: number;
  currency: string;
  sale_order_id: string | null;
  receivable_id: string | null;
}

/**
 * Cobros en efectivo de los clientes agrupados por operación (orden de venta). Solo se revisan las operaciones que
 * recibieron efectivo en los últimos días, pero de cada una se suma todo el efectivo: el umbral aplica al total.
 */
export async function loadCashPayments(admin: AdminClient, dealerId: string, date: string, { lookbackDays = CASH_LOOKBACK_DAYS }: CashLookup = {}): Promise<CashPayment[]> {
  // PostgREST devuelve como máximo 1000 filas por consulta: con una ventana larga se lee por páginas.
  const recent: PaymentRow[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from("payments")
      .select("id, date, amount, currency, sale_order_id, receivable_id")
      .eq("dealer_id", dealerId)
      .eq("method", "cash")
      .eq("record_status", "active")
      .is("payable_id", null)
      .gte("date", shiftDate(date, -lookbackDays))
      .lte("date", date)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    recent.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) break;
  }

  const recentReceivableIds = [...new Set(recent.map((row) => row.receivable_id).filter((id): id is string => Boolean(id)))];
  const orderIds = new Set(recent.map((row) => row.sale_order_id).filter((id): id is string => Boolean(id)));
  for (const part of chunks(recentReceivableIds)) {
    const { data, error } = await admin.from("receivables").select("id, sale_order_id").eq("dealer_id", dealerId).in("id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) if (row.sale_order_id) orderIds.add(row.sale_order_id);
  }
  return loadCashPaymentsForOrders(admin, dealerId, [...orderIds], date);
}

/** Todo el efectivo cobrado hasta la fecha en las operaciones indicadas, ya sea del pago o de su cuenta por cobrar. */
export async function loadCashPaymentsForOrders(admin: AdminClient, dealerId: string, orderList: readonly string[], date: string): Promise<CashPayment[]> {
  if (orderList.length === 0) return [];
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
      .select("id, date, amount, currency, sale_order_id, receivable_id")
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
      customerId: order.customerId,
      customerName: (order.customerId ? names.get(order.customerId) : null) ?? "El cliente",
      date: payment.date,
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

export async function loadKycProfiles(admin: AdminClient, dealerId: string, date: string): Promise<KycAlertProfile[]> {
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

/** Datos de la ficha de los clientes indicados que sirven para la debida diligencia ampliada (art. 26 e). */
export async function loadDiligenceProfiles(admin: AdminClient, dealerId: string, customerIds: readonly string[]): Promise<Map<string, DiligenceProfile>> {
  const profiles = new Map<string, DiligenceProfile>();
  for (const part of chunks([...new Set(customerIds)])) {
    const { data, error } = await admin
      .from("customer_kyc_profiles")
      .select("customer_id, residence_country, bank_reference, commercial_references, verification_notes")
      .eq("dealer_id", dealerId)
      .in("customer_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      profiles.set(row.customer_id, {
        residenceCountry: row.residence_country,
        bankReference: row.bank_reference,
        commercialReferences: row.commercial_references,
        verificationNotes: row.verification_notes
      });
    }
  }
  return profiles;
}

/** Casos del art. 26 e de un cliente, para mostrarlos en su ficha. Mira todas sus operaciones, sin límite de días. */
export async function loadCustomerEnhancedCases(admin: AdminClient, dealerId: string, customerId: string, date: string, referenceRate: number | null): Promise<EnhancedCashCase[]> {
  const { data, error } = await admin.from("sale_orders").select("id").eq("dealer_id", dealerId).eq("customer_id", customerId);
  if (error) throw new Error(error.message);
  const payments = await loadCashPaymentsForOrders(admin, dealerId, (data ?? []).map((row) => row.id), date);
  const profiles = await loadDiligenceProfiles(admin, dealerId, [customerId]);
  return buildEnhancedCashCases(payments, referenceRate, profiles);
}

/** Operaciones cuyo reporte de efectivo ya se registró (enviado o revisado como no aplicable), por id de orden. */
export async function loadCashReportRecords(admin: AdminClient, dealerId: string): Promise<CashReportRecord[]> {
  const { data, error } = await admin
    .from("cash_transaction_reports")
    .select("sale_order_id, status, reported_on, reference, amount_usd, note, created_at, updated_at")
    .eq("dealer_id", dealerId);
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    saleOrderId: row.sale_order_id,
    status: row.status === "sent" ? "sent" : "not_required",
    reportedOn: row.reported_on,
    reference: row.reference,
    amountUsd: row.amount_usd == null ? null : Number(row.amount_usd),
    note: row.note,
    updatedAt: row.updated_at
  }));
}

/** Alertas de cumplimiento de un concesionario: efectivo desde el umbral y fichas por revisar. */
export async function collectComplianceAlerts(admin: AdminClient, dealerId: string, date: string): Promise<DailyAlert[]> {
  const { data: settings, error } = await admin.from("dealer_compliance_settings").select("*").eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error(error.message);
  const config = configFromRow(settings);

  // La capacitación anual solo se vigila al cierre del año: el resto del año no hay nada que avisar.
  const trainingYear = Number(date.slice(0, 4));
  const trainingSeason = Number(date.slice(5, 7)) >= TRAINING_REMINDER_FROM_MONTH;
  const [payments, profiles, records, openCases, holidays, prosecutorPending, trainingStatus] = await Promise.all([
    loadCashPayments(admin, dealerId, date),
    loadKycProfiles(admin, dealerId, date),
    loadCashReportRecords(admin, dealerId),
    loadOpenSuspicionDates(admin, dealerId),
    loadHolidayRows(admin, dealerId),
    countPendingProsecutorNotices(admin, dealerId),
    trainingSeason ? loadTrainingStatus(admin, dealerId, trainingYear) : Promise.resolve(null)
  ]);
  // Una operación que el oficial ya registró no vuelve a avisar, ni cuenta como «sin tipo de cambio».
  const resolved = new Set(records.map((record) => record.saleOrderId));
  // La debida diligencia ampliada no depende del reporte de efectivo: se evalúa con todos los cobros.
  const diligenceProfiles = await loadDiligenceProfiles(admin, dealerId, payments.map((payment) => payment.customerId).filter((id): id is string => Boolean(id)));
  const enhanced = buildEnhancedCashCases(payments, config.referenceExchangeRate, diligenceProfiles);
  // Estos avisos también le llegan al oficial de cumplimiento designado, no solo al dueño.
  return [
    ...buildCashReportAlerts(payments.filter((payment) => !resolved.has(payment.actKey)), config, date),
    ...buildEnhancedDiligenceAlerts(enhanced),
    ...buildKycAlerts(profiles, date),
    ...buildRosAlerts(openCases, date, holidayDates(holidays)),
    ...buildProsecutorAlerts(prosecutorPending, date),
    ...(trainingStatus ? buildTrainingAlerts(trainingStatus, date) : [])
  ].map((alert): DailyAlert => ({ ...alert, audience: "compliance" }));
}
