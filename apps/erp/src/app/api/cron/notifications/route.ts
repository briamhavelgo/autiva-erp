import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logEvent } from "@/lib/logger";
import { sendMail } from "@/lib/mailer";
import { renderNotificationDigest } from "@/lib/notification-email";
import { collectComplianceAlerts } from "@/lib/compliance-alerts-data";
import { sendOfficerDigest } from "@/lib/officer-digest";
import { buildDailyAlerts, previousPeriod, santoDomingoDate, type DailyAlert } from "@/lib/time-alerts";
import {
  buildCrmAgreementDueAlerts,
  buildCrmAgreementOverdueAlerts,
  buildCrmDeliveryFollowupAlerts,
  buildCrmPostSaleFollowupAlerts,
  crmDeliveryQueryCutoff,
  type CrmReminder
} from "@/lib/crm-reminders";
import { certificateValidTo, type EcfReadinessInput } from "@/lib/ecf-readiness";
import { purgeOrphanClaimAttachments, purgeOrphanCustomerAttachments } from "@/lib/claim-attachments-cleanup";
import { CXC_STRICT_MAX_ROWS, readPaginatedRows } from "@/lib/read-paginated-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const ERP_URL = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";
const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";
const MAX_EMAIL_ITEMS = 50;

interface DealerRow {
  id: string;
  name: string;
  settings: unknown;
  ecf_enabled: boolean;
  ecf_cert_meta: unknown;
  ecf_mandatory_at: string | null;
}

function numberSetting(settings: unknown, key: string, fallback: number): number {
  const value = settings && typeof settings === "object" ? (settings as Record<string, unknown>)[key] : undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function periodBounds(period: string): { start: string; end: string } {
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(4, 6));
  const start = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(year, month, 1));
  const end = `${endDate.getUTCFullYear()}-${String(endDate.getUTCMonth() + 1).padStart(2, "0")}-01`;
  return { start, end };
}

function aggregateOverdueByCurrency(
  receivables: Array<{ id: string; currency: string | null }>,
  overdueRows: Array<{ receivable_id: string; amount: number; paid_amount: number | null }>
): Array<{ currency: string; count: number; amount: number }> {
  const currencyByReceivable = new Map(receivables.map((row) => [row.id, row.currency as string]));
  const overdueByCurrency = new Map<string, { count: number; amount: number }>();
  for (const row of overdueRows) {
    const currency = currencyByReceivable.get(row.receivable_id);
    if (!currency) continue;
    const current = overdueByCurrency.get(currency) ?? { count: 0, amount: 0 };
    current.count += 1;
    current.amount += Math.max(0, Number(row.amount) - Number(row.paid_amount ?? 0));
    overdueByCurrency.set(currency, current);
  }
  return [...overdueByCurrency.entries()].map(([currency, value]) => ({ currency, ...value }));
}

async function collectDailyAlerts(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  dealer: DealerRow,
  date: string,
  period: string,
  overdue: Array<{ currency: string; count: number; amount: number }>
): Promise<(DailyAlert | CrmReminder)[]> {
  const today = date;
  const { start, end } = periodBounds(period);

  const threshold = numberSetting(dealer.settings, "low_stock_threshold", 3);
  const agedDays = numberSetting(dealer.settings, "aged_days", 60);
  const agedCutoff = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)) - agedDays))
    .toISOString()
    .slice(0, 10);

  const [{ count: available }, { data: stockRows }] = await Promise.all([
    admin
      .from("vehicles")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .eq("status", "available"),
    admin
      .from("vehicles")
      .select("id, acquired_at, arrived_at")
      .eq("dealer_id", dealer.id)
      .eq("status", "available")
  ]);
  // La antigüedad corre desde la llegada al dealer; en tránsito no cuenta como stock viejo.
  const aged = (stockRows ?? []).filter((vehicle) => {
    const base = vehicle.arrived_at ?? vehicle.acquired_at;
    return base ? base < agedCutoff : false;
  }).length;

  const reports: { label: string; exists: boolean }[] = [];
  const { count: purchaseDocuments } = await admin
    .from("supplier_tax_documents")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealer.id)
    .eq("record_status", "active")
    .gte("issue_date", start)
    .lt("issue_date", end);
  if ((purchaseDocuments ?? 0) > 0) {
    const report606 = await admin
      .from("supplier_tax_606_reports")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .eq("period", period);
    reports.push({ label: "606", exists: (report606.count ?? 0) > 0 });
  }

  const { count: issuedInvoices } = await admin
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealer.id)
    .gte("issue_date", start)
    .lt("issue_date", end)
    .is("cancelled_at", null)
    .not("ncf", "like", "E%");
  if ((issuedInvoices ?? 0) > 0) {
    const report607 = await admin
      .from("sales_tax_607_reports")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .eq("period", period);
    reports.push({ label: "607", exists: (report607.count ?? 0) > 0 });
  }

  const { count: cancelledInvoices } = await admin
    .from("invoices")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealer.id)
    .gte("cancelled_at", start)
    .lt("cancelled_at", end);
  const report608 = await admin
    .from("sales_tax_608_reports")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealer.id)
    .eq("period", period);
  if ((cancelledInvoices ?? 0) > 0) {
    reports.push({ label: "608", exists: (report608.count ?? 0) > 0 });
  }

  const [{ count: retainedInPeriod }, { count: retainedWithoutDate }] = await Promise.all([
    admin
      .from("foreign_service_payments")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .gte("isr_retained_at", start)
      .lt("isr_retained_at", end),
    admin
      .from("foreign_service_payments")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .is("isr_retained_at", null)
      .gte("document_date", start)
      .lt("document_date", end)
  ]);
  if ((retainedInPeriod ?? 0) + (retainedWithoutDate ?? 0) > 0) {
    const report609 = await admin
      .from("sales_tax_609_reports")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .eq("period", period);
    reports.push({ label: "609", exists: (report609.count ?? 0) > 0 });
  }

  // Series NCF tradicionales (B01, B02, B14, B15): avisan cuando quedan pocos números o falta poco para el vencimiento.
  const { data: fiscalSeries } = await admin
    .from("ncf_sequences")
    .select("id, ncf_type, prefix, current, enabled, range_start, range_end, expires_at, authorization_number")
    .eq("dealer_id", dealer.id)
    .eq("enabled", true);

  const [{ data: ecfSequences }, { data: b17Sequence }] = await Promise.all([
    admin
      .from("ecf_sequences")
      .select("ecf_type, range_end, current, expires_at, enabled")
      .eq("dealer_id", dealer.id)
      .eq("enabled", true),
    admin
      .from("b17_sequences")
      .select("range_end, current, valid_until, enabled")
      .eq("dealer_id", dealer.id)
      .eq("enabled", true)
      .maybeSingle()
  ]);

  const ecf: EcfReadinessInput = {
    enabled: Boolean(dealer.ecf_enabled),
    mandatoryAt: dealer.ecf_mandatory_at,
    certificateValidTo: certificateValidTo(dealer.ecf_cert_meta),
    sequences: (ecfSequences ?? []).map((row) => ({
      type: row.ecf_type,
      remaining: Math.max(0, Number(row.range_end) - Number(row.current)),
      expiresAt: row.expires_at
    })),
    b17: b17Sequence
      ? {
          remaining: Math.max(0, Number(b17Sequence.range_end) - Number(b17Sequence.current)),
          validUntil: b17Sequence.valid_until
        }
      : null
  };

  const [{ data: agreements }, { data: deliveries }, { data: postSaleFollowups }, { count: overdueConduces }] = await Promise.all([
    admin
      .from("sale_agreements")
      .select("id, dealer_id, status, committed_date, profiles!sale_agreements_assigned_to_fkey(full_name)")
      .eq("dealer_id", dealer.id)
      .eq("status", "pending")
      .lte("committed_date", new Date(Date.parse(`${date}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10)),
    admin
      .from("lead_followups")
      .select("id, dealer_id, lead_id, followup_type, status, scheduled_at, profiles!lead_followups_assigned_to_fkey(full_name)")
      .eq("dealer_id", dealer.id)
      .eq("followup_type", "delivery")
      .eq("status", "pending")
      .lt("scheduled_at", crmDeliveryQueryCutoff(date)),
    admin
      .from("post_sale_followups")
      .select("id, dealer_id, status, due_date")
      .eq("dealer_id", dealer.id)
      .eq("status", "pending")
      .lte("due_date", date),
    admin
      .from("vehicle_exits")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", dealer.id)
      .is("returned_at", null)
      .is("voided_at", null)
      .lt("expected_return_at", new Date().toISOString())
  ]);

  const crmAlerts: CrmReminder[] = [
    ...buildCrmAgreementDueAlerts((agreements ?? []).map((row) => ({
      id: row.id,
      dealer_id: row.dealer_id,
      status: row.status,
      committed_date: row.committed_date,
      responsible: row.profiles?.full_name ?? null
    })), dealer.id, date),
    ...buildCrmAgreementOverdueAlerts((agreements ?? []).map((row) => ({
      id: row.id,
      dealer_id: row.dealer_id,
      status: row.status,
      committed_date: row.committed_date,
      responsible: row.profiles?.full_name ?? null
    })), dealer.id, date),
    ...buildCrmDeliveryFollowupAlerts((deliveries ?? []).map((row) => ({
      id: row.id,
      dealer_id: row.dealer_id,
      lead_id: row.lead_id,
      followup_type: row.followup_type,
      status: row.status,
      scheduled_at: row.scheduled_at,
      responsible: row.profiles?.full_name ?? null
    })), dealer.id, date),
    ...buildCrmPostSaleFollowupAlerts((postSaleFollowups ?? []).map((row) => ({
      id: row.id,
      dealer_id: row.dealer_id,
      status: row.status,
      due_date: row.due_date,
      responsible: null
    })), dealer.id, date)
  ];

  return [...buildDailyAlerts({
    date,
    period,
    overdue,
    lowStock: { available: available ?? 0, threshold },
    aged: { count: aged ?? 0, days: agedDays },
    overdueConduces: overdueConduces ?? 0,
    missingFiscal: reports.filter((report) => !report.exists).map((report) => report.label),
    ecf,
    fiscalSeries: (fiscalSeries ?? []).map((row) => ({
      id: row.id,
      ncfType: row.ncf_type,
      prefix: row.prefix,
      current: row.current,
      enabled: row.enabled,
      rangeStart: row.range_start,
      rangeEnd: row.range_end,
      expiresAt: row.expires_at,
      authorizationNumber: row.authorization_number
    }))
  }), ...crmAlerts];
}

async function refreshDealerOverdueReceivables(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  dealer: DealerRow,
  date: string
) {
  const [receivables, overdueRows] = await Promise.all([
    readPaginatedRows(
      (from, to) =>
        admin
          .from("receivables")
          .select("id, currency, status")
          .eq("dealer_id", dealer.id)
          .in("status", ["active", "defaulted"])
          .order("id")
          .range(from, to),
      1000,
      CXC_STRICT_MAX_ROWS,
      { failOnIncomplete: true }
    ),
    readPaginatedRows(
      (from, to) =>
        admin
          .from("amortizations")
          .select("id, amount, paid_amount, receivable_id")
          .eq("dealer_id", dealer.id)
          .in("status", ["pending", "overdue"])
          .lt("due_date", date)
          .order("id")
          .range(from, to),
      1000,
      CXC_STRICT_MAX_ROWS,
      { failOnIncomplete: true }
    )
  ]);

  const { data, error } = await admin.rpc("refresh_receivable_overdue", { p_dealer_id: dealer.id });
  if (error) throw new Error(error.message);
  const result = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
  return {
    installmentsMarked: Number(result.installments_marked ?? 0) || 0,
    receivablesDefaulted: Number(result.receivables_defaulted ?? 0) || 0,
    overdue: aggregateOverdueByCurrency(receivables, overdueRows)
  };
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const date = santoDomingoDate();
  const period = previousPeriod();

  const { data: dealers, error } = await admin
    .from("dealers")
    .select("id, name, settings, ecf_enabled, ecf_cert_meta, ecf_mandatory_at")
    .neq("status", "suspended");
  if (error) {
    logEvent("error", "notification_cron_failed", { stage: "dealers", message: error.message });
    return NextResponse.json({ error: "No se pudieron leer los concesionarios" }, { status: 500 });
  }

  let overdueInstallmentsMarked = 0;
  let receivablesDefaulted = 0;
  let cxcFailures = 0;
  let created = 0;
  let emails = 0;
  let skipped = 0;

  for (const dealer of (dealers ?? []) as DealerRow[]) {
    try {
      let overdueAlerts: Array<{ currency: string; count: number; amount: number }> = [];
      try {
        const refreshed = await refreshDealerOverdueReceivables(admin, dealer, date);
        overdueInstallmentsMarked += refreshed.installmentsMarked;
        receivablesDefaulted += refreshed.receivablesDefaulted;
        overdueAlerts = refreshed.overdue;
      } catch (overdueError) {
        cxcFailures += 1;
        logEvent("error", "receivable_overdue_refresh_failed", {
          dealerId: dealer.id,
          message: overdueError instanceof Error ? overdueError.message : "unknown"
        });
      }

      const alerts = await collectDailyAlerts(admin, dealer, date, period, overdueAlerts);
      // Cumplimiento PLA/FT: un fallo aquí no debe impedir las demás alertas del dealer.
      try {
        alerts.push(...(await collectComplianceAlerts(admin, dealer.id, date)));
      } catch (complianceError) {
        logEvent("error", "compliance_alerts_failed", {
          dealerId: dealer.id,
          message: complianceError instanceof Error ? complianceError.message : "unknown"
        });
      }
      if (alerts.length > 0) {
        const { error: alertError } = await admin.from("notifications").upsert(
          alerts.map((alert) => ({
            dealer_id: dealer.id,
            type: alert.type,
            title: alert.title,
            body: alert.body,
            link: alert.link,
            app: alert.app,
            audience: "audience" in alert ? (alert.audience ?? "owner") : "owner",
            dedupe_key: alert.dedupe_key
          })),
          { onConflict: "dealer_id,dedupe_key", ignoreDuplicates: true }
        );
        if (alertError) {
          logEvent("error", "notification_alerts_failed", { dealerId: dealer.id, message: alertError.message });
        } else {
          created += alerts.length;
        }
      }

      const { data: owner } = await admin
        .from("profiles")
        .select("id")
        .eq("dealer_id", dealer.id)
        .eq("role", "owner")
        .eq("is_active", true)
        .maybeSingle();
      // El oficial de cumplimiento designado recibe aparte los avisos de cumplimiento. Un fallo aquí no frena el resumen del dueño.
      try {
        if (await sendOfficerDigest(admin, dealer, owner?.id ?? null, { sendMail, erpUrl: ERP_URL, crmUrl: CRM_URL })) emails += 1;
      } catch (officerError) {
        logEvent("error", "officer_digest_failed", { dealerId: dealer.id, message: officerError instanceof Error ? officerError.message : "unknown" });
      }

      if (!owner) {
        skipped += 1;
        continue;
      }

      const { data: ownerUser, error: ownerError } = await admin.auth.admin.getUserById(owner.id);
      const email = ownerUser?.user?.email;
      if (ownerError || !email) {
        skipped += 1;
        continue;
      }

      const { data: pending } = await admin
        .from("notifications")
        .select("id, type, title, body, link, app, created_at")
        .eq("dealer_id", dealer.id)
        .is("email_sent_at", null)
        .order("created_at", { ascending: true })
        .limit(MAX_EMAIL_ITEMS);
      if (!pending?.length) continue;

      const digest = renderNotificationDigest({
        dealerName: dealer.name,
        items: pending,
        erpUrl: ERP_URL,
        crmUrl: CRM_URL
      });
      const mail = await sendMail({ to: email, subject: digest.subject, html: digest.html });
      if (!mail.sent) {
        skipped += 1;
        continue;
      }

      const { error: markError } = await admin
        .from("notifications")
        .update({ email_sent_at: new Date().toISOString() })
        .in("id", pending.map((item) => item.id));
      if (markError) {
        logEvent("error", "notification_email_mark_failed", { dealerId: dealer.id, message: markError.message });
      } else {
        emails += 1;
      }
    } catch (dealerError) {
      logEvent("error", "notification_dealer_failed", {
        dealerId: dealer.id,
        message: dealerError instanceof Error ? dealerError.message : "unknown"
      });
      skipped += 1;
    }
  }

  let claimAttachmentsPurged = 0;
  let customerAttachmentsPurged = 0;
  for (const dealer of (dealers ?? []) as DealerRow[]) {
    claimAttachmentsPurged += await purgeOrphanClaimAttachments(dealer.id);
    customerAttachmentsPurged += await purgeOrphanCustomerAttachments(dealer.id);
  }

  // Reservas para dealers aliados: cierra las que vencieron y libera sus unidades. La base aplica la misma regla
  // al vender o reservar, así que un fallo aquí no deja unidades bloqueadas.
  let reservationsExpired = 0;
  try {
    const { data, error: reservationsError } = await admin.rpc("expire_vehicle_reservations");
    if (reservationsError) throw new Error(reservationsError.message);
    reservationsExpired = data ?? 0;
  } catch (reservationsError) {
    logEvent("error", "notification_cron_failed", {
      stage: "vehicle_reservations",
      message: reservationsError instanceof Error ? reservationsError.message : "unknown"
    });
  }

  return NextResponse.json({
    date, period, dealers: dealers?.length ?? 0, alerts: created, emails, skipped, claimAttachmentsPurged, customerAttachmentsPurged, reservationsExpired,
    overdueInstallmentsMarked, receivablesDefaulted, cxcFailures
  });
}
