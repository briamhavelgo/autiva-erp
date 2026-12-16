import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { summarizeCashActs } from "@/lib/compliance-alerts";
import { loadCashPayments, loadCashPaymentsForOrders, loadCashReportRecords, loadDiligenceProfiles, loadKycProfiles } from "@/lib/compliance-alerts-data";
import { buildCashPanel, buildKycPanel, panelCounters, type CashPanel, type KycPanelRow, type PanelCounters } from "@/lib/compliance-panel";
import { chunks } from "@/lib/chunks";
import { buildEnhancedCashCases, type EnhancedCashCase } from "@/lib/enhanced-diligence";
import { configFromRow, type ComplianceConfig } from "@/lib/kyc";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export interface CompliancePanelData {
  config: ComplianceConfig;
  cash: CashPanel;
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
  const enhanced = buildEnhancedCashCases(payments, config.referenceExchangeRate, diligenceProfiles);
  const kyc = buildKycPanel(profiles, today);
  return { config, cash, enhanced, kyc, counters: panelCounters(cash, kyc, enhanced) };
}

/** Efectivo total de una operación al día de hoy, en dólares, para dejarlo como evidencia al registrar el reporte. */
export async function loadOrderCashUsd(admin: AdminClient, dealerId: string, orderId: string, today: string, referenceRate: number | null): Promise<{ usd: number; unconverted: number } | null> {
  const payments = await loadCashPaymentsForOrders(admin, dealerId, [orderId], today);
  const act = summarizeCashActs(payments, referenceRate)[0];
  return act ? { usd: act.usd, unconverted: act.unconverted } : null;
}
