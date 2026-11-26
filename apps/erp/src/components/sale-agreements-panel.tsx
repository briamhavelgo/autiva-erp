import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { agreementBenefitParts, crmAgreementHref, isSaleAgreementOverdue, saleAgreementTypeLabel, SALE_AGREEMENT_STATUS_LABELS, wasRescheduled } from "@/lib/sale-agreements";

// Un texto largo sin espacios no debe ensanchar la página.
const WRAP = "[overflow-wrap:anywhere]";

const CRM_URL = process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001";

function todayInDealerZone(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
}

/**
 * Acuerdos comerciales de una venta o de un cliente (solo lectura; se registran en el CRM).
 * Los acuerdos los protege el CRM: quien no tiene rol o plan para verlos recibe una lista
 * vacía de la base y el panel no se muestra.
 */
export async function SaleAgreementsPanel({ orderId, customerId }: { orderId?: string; customerId?: string }) {
  if (!orderId && !customerId) return null;
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("sale_agreements")
    .select("id, agreement_type, description, conditions, committed_date, committed_time, original_committed_date, status, status_reason, fulfilled_on, benefit_amount, benefit_quantity, benefit_km_limit, valid_until, assigned_to, profiles!sale_agreements_assigned_to_fkey(full_name), sale_orders!sale_agreements_same_dealer_order_fkey(order_no)")
    .order("committed_date", { ascending: true })
    .limit(50);
  if (orderId) query = query.eq("sale_order_id", orderId);
  else if (customerId) query = query.eq("customer_id", customerId);

  const { data: agreements, error } = await query;
  if (error || !agreements?.length) return null;
  const today = todayInDealerZone();

  // Motivo de la última reprogramación de cada acuerdo (el historial lo protege el CRM igual que los acuerdos).
  const rescheduledIds = agreements.filter(wasRescheduled).map((agreement) => agreement.id);
  const { data: rescheduleEvents } = rescheduledIds.length
    ? await supabase
        .from("sale_agreement_events")
        .select("agreement_id, reason, created_at")
        .eq("event_type", "rescheduled")
        .in("agreement_id", rescheduledIds)
        .order("created_at", { ascending: false })
        .limit(500)
    : { data: [] };
  const lastRescheduleReason = new Map<string, string | null>();
  for (const event of rescheduleEvents ?? []) {
    if (!lastRescheduleReason.has(event.agreement_id)) lastRescheduleReason.set(event.agreement_id, event.reason);
  }

  return (
    <Card>
      <CardHeader><CardTitle>Acuerdos de venta</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">Compromisos asumidos con el cliente al vender. Se registran y se les da seguimiento en el CRM.</p>
        <ul className="divide-y rounded-md border">
          {agreements.map((agreement) => {
            const overdue = isSaleAgreementOverdue(agreement.status, agreement.committed_date, today);
            const benefitParts = agreementBenefitParts(agreement, fmtDate);
            const rescheduled = wasRescheduled(agreement);
            const rescheduleReason = lastRescheduleReason.get(agreement.id);
            return (
              <li key={agreement.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="font-medium">
                    {saleAgreementTypeLabel(agreement.agreement_type)}
                    {customerId && agreement.sale_orders?.order_no ? <span className="font-normal text-muted-foreground"> · {agreement.sale_orders.order_no}</span> : null}
                  </p>
                  <p className={`whitespace-pre-line text-muted-foreground ${WRAP}`}>{agreement.description}</p>
                  {agreement.conditions ? <p className={`whitespace-pre-line text-muted-foreground ${WRAP}`}>Condiciones: {agreement.conditions}</p> : null}
                  {benefitParts.length ? <p className="text-muted-foreground">{benefitParts.join(" · ")}</p> : null}
                  <p className="text-muted-foreground">Responsable: {agreement.profiles?.full_name ?? "Sin responsable"}</p>
                  <p className={overdue ? "text-destructive" : "text-muted-foreground"}>
                    {agreement.status === "fulfilled" && agreement.fulfilled_on
                      ? `Cumplido el ${fmtDate(agreement.fulfilled_on)}`
                      : `Compromiso: ${fmtDate(agreement.committed_date)}${agreement.committed_time ? ` · ${agreement.committed_time.slice(0, 5)}` : ""}${overdue ? " · vencido" : ""}`}
                  </p>
                  {rescheduled ? (
                    <p className={`text-muted-foreground ${WRAP}`}>
                      Reprogramado · fecha original {fmtDate(agreement.original_committed_date)}
                      {rescheduleReason ? ` · Motivo: ${rescheduleReason}` : ""}
                    </p>
                  ) : null}
                  {agreement.status === "cancelled" && agreement.status_reason ? <p className={`text-muted-foreground ${WRAP}`}>Cancelado · {agreement.status_reason}</p> : null}
                  {agreement.status === "fulfilled" && agreement.status_reason ? <p className={`text-muted-foreground ${WRAP}`}>Nota de cierre: {agreement.status_reason}</p> : null}
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <Badge variant={agreement.status === "fulfilled" ? "success" : agreement.status === "cancelled" ? "secondary" : overdue ? "destructive" : "info"}>
                    {SALE_AGREEMENT_STATUS_LABELS[agreement.status] ?? agreement.status}
                  </Badge>
                  <a className="text-primary underline-offset-2 hover:underline" href={crmAgreementHref(CRM_URL, agreement.id)} target="_blank" rel="noopener noreferrer">
                    Abrir en el CRM
                  </a>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
