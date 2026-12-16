import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { summarizeCashActs } from "@/lib/compliance-alerts";
import { loadCashPayments, loadCashPaymentsForOrders, loadCashReportRecords, loadDiligenceProfiles, loadKycProfiles } from "@/lib/compliance-alerts-data";
import {
  buildCashPanel,
  buildKycPanel,
  isCashReportEventKind,
  panelCounters,
  sortCashReportEvents,
  type CashPanel,
  type CashReportEvent,
  type KycPanelRow,
  type PanelCounters
} from "@/lib/compliance-panel";
import { chunks } from "@/lib/chunks";
import { buildEnhancedCashCases, type EnhancedCashCase } from "@/lib/enhanced-diligence";
import { configFromRow, type ComplianceConfig } from "@/lib/kyc";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export interface CompliancePanelData {
  config: ComplianceConfig;
  cash: CashPanel;
  /** Historial del registro de cada operación de la tabla de efectivo, por id de orden (del más nuevo al más viejo). */
  cashEvents: Record<string, CashReportEvent[]>;
  /** Efectivo diario mayor a US$15,000 de clientes no residentes o de residencia desconocida (art. 26 e). */
  enhanced: EnhancedCashCase[];
  kyc: KycPanelRow[];
  counters: PanelCounters;
}

async function loadConfig(admin: AdminClient, dealerId: string): Promise<ComplianceConfig> {
  const { data, error } = await admin.from("dealer_compliance_settings").select("*").eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error(error.message);
  return configFromRow(data);
}

/** Clientes de la lista que ya tienen ficha «Conozca su Cliente». */
async function loadCustomersWithKyc(admin: AdminClient, dealerId: string, customerIds: readonly string[]): Promise<Set<string>> {
  const found = new Set<string>();
  for (const part of chunks(customerIds)) {
    const { data, error } = await admin.from("customer_kyc_profiles").select("customer_id").eq("dealer_id", dealerId).in("customer_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) found.add(row.customer_id);
  }
  return found;
}

/** Historial del registro del reporte de efectivo de las operaciones indicadas, por id de orden. */
export async function loadCashReportEvents(admin: AdminClient, dealerId: string, orderIds: readonly string[]): Promise<Record<string, CashReportEvent[]>> {
  const byOrder: Record<string, CashReportEvent[]> = {};
  for (const part of chunks(orderIds)) {
    const { data, error } = await admin
      .from("cash_transaction_report_events")
      .select("sale_order_id, event, status, reported_on, reference, amount_usd, note, reason, actor_name, created_at")
      .eq("dealer_id", dealerId)
      .in("sale_order_id", part);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      if (!isCashReportEventKind(row.event)) continue;
      (byOrder[row.sale_order_id] ??= []).push({
        event: row.event,
        status: row.status === "sent" ? "sent" : "not_required",
        reportedOn: row.reported_on,
        reference: row.reference,
        amountUsd: row.amount_usd == null ? null : Number(row.amount_usd),
        note: row.note,
        reason: row.reason,
        actorName: row.actor_name,
        createdAt: row.created_at
      });
    }
  }
  for (const key of Object.keys(byOrder)) byOrder[key] = sortCashReportEvents(byOrder[key] ?? []);
  return byOrder;
}

/** Todo lo que muestra el panel de cumplimiento de un concesionario. Se llama con el cliente de servicio: el rol se valida antes. */
export async function loadCompliancePanel(admin: AdminClient, dealerId: string, today: string, rangeDays: number): Promise<CompliancePanelData> {
  const config = await loadConfig(admin, dealerId);
  const [payments, records, profiles] = await Promise.all([
    loadCashPayments(admin, dealerId, today, { lookbackDays: rangeDays }),
    loadCashReportRecords(admin, dealerId),
    loadKycProfiles(admin, dealerId, today)
  ]);
  const acts = summarizeCashActs(payments, config.referenceExchangeRate);
  const customerIds = [...new Set(acts.map((act) => act.customerId).filter((id): id is string => Boolean(id)))];
  const [withKyc, diligenceProfiles] = await Promise.all([loadCustomersWithKyc(admin, dealerId, customerIds), loadDiligenceProfiles(admin, dealerId, customerIds)]);
  const cash = buildCashPanel(acts, records, config.cashReportThresholdUsd, withKyc);
  const cashEvents = await loadCashReportEvents(admin, dealerId, cash.rows.map((row) => row.act.actKey));
  const enhanced = buildEnhancedCashCases(payments, config.referenceExchangeRate, diligenceProfiles);
  const kyc = buildKycPanel(profiles, today);
  return { config, cash, cashEvents, enhanced, kyc, counters: panelCounters(cash, kyc, enhanced) };
}

/** Efectivo total de una operación al día de hoy, en dólares, para dejarlo como evidencia al registrar el reporte. */
export async function loadOrderCashUsd(admin: AdminClient, dealerId: string, orderId: string, today: string, referenceRate: number | null): Promise<{ usd: number; unconverted: number } | null> {
  const payments = await loadCashPaymentsForOrders(admin, dealerId, [orderId], today);
  const act = summarizeCashActs(payments, referenceRate)[0];
  return act ? { usd: act.usd, unconverted: act.unconverted } : null;
}
