import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@autiva/ui/components";
import { LeadArchiveControl } from "@/components/archived-leads";
import { LeadActivity } from "@/components/lead-activity";
import { LeadFollowupForm } from "@/components/lead-followup-form";
import { LeadFollowupList } from "@/components/lead-followup-list";
import { LeadVehicleQuotes } from "@/components/lead-vehicle-quotes";
import { LeadForm } from "../new/form";
import { isLeadAssignee } from "@/lib/lead-validation";
import { fmtMoney } from "@/lib/format";
import { LEAD_SOURCE_OPTIONS, type LeadStageConfig } from "@/lib/lead-pipeline";
import { addCalendarDays, santoDomingoDate } from "@/lib/lead-vehicle-quotes";
import { AGREEMENT_STATUS_LABELS, AGREEMENT_TYPE_LABELS, type AgreementType } from "@/lib/sale-agreements";

export const metadata: Metadata = { title: "Prospecto | Autiva CRM" };

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santo_Domingo"
  }).format(new Date(value));
}

export default async function LeadDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireActiveDealer();
  const { id } = await params;
  const dealerId = session.profile.dealer_id;
  if (!dealerId) notFound();

  const supabase = await createSupabaseServerClient();
  const { data: lead, error } = await supabase
    .from("leads")
    .select("id, name, phone, email, source, stage, lost_reason, interest_make, interest_model, budget, budget_currency, amount, amount_currency, assigned_to, archived_at, archived_by")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error) throw error;
  if (!lead) notFound();

  const { data: profiles, error: profilesError } = await supabase
    .from("profiles")
    .select("id, dealer_id, full_name, role, is_active")
    .eq("dealer_id", dealerId);
  if (profilesError) throw profilesError;
  const sameDealerProfiles = profiles ?? [];
  const archived = lead.archived_at !== null;
  // Marca como vencidas las cotizaciones cuya vigencia pasó. Si falla, la pantalla igual las muestra vencidas.
  await supabase.rpc("expire_lead_vehicle_quotes");
  const [activityResult, pipelineResult, pendingFollowupsResult, historyFollowupsResult, quotesResult, vehiclesResult] = await Promise.all([
    supabase.from("lead_activities")
      .select("id, activity_type, note, old_stage, new_stage, old_assigned_to, new_assigned_to, reason, actor_id, created_at")
      .eq("dealer_id", dealerId)
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false }),
    supabase.from("dealer_lead_stages")
      .select("stage_key, label, category, sort_order, is_default")
      .eq("dealer_id", dealerId),
    supabase.from("lead_followups")
      .select("id, lead_id, followup_type, assigned_to, scheduled_at, status, note")
      .eq("dealer_id", dealerId)
      .eq("lead_id", lead.id)
      .eq("status", "pending")
      .order("scheduled_at", { ascending: true })
      .limit(10),
    supabase.from("lead_followups")
      .select("id, lead_id, followup_type, assigned_to, scheduled_at, status, note")
      .eq("dealer_id", dealerId)
      .eq("lead_id", lead.id)
      .in("status", ["completed", "cancelled"])
      .order("scheduled_at", { ascending: false })
      .limit(10),
    supabase.from("lead_vehicle_quotes")
      .select("id, quote_no, vehicle_snapshot, price, currency, conditions, valid_until, status, created_at, charges, payment_form, payment_details")
      .eq("dealer_id", dealerId)
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: false }),
    supabase.from("crm_available_vehicles")
      .select("id, dealer_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, list_price, list_currency, location, description, photos, is_consigned")
      .eq("dealer_id", dealerId)
      .order("make")
      .order("model")
      .limit(100)
  ]);
  if (activityResult.error) throw activityResult.error;
  if (pipelineResult.error) throw pipelineResult.error;
  if (pendingFollowupsResult.error) throw pendingFollowupsResult.error;
  if (historyFollowupsResult.error) throw historyFollowupsResult.error;
  if (quotesResult.error) throw quotesResult.error;
  if (vehiclesResult.error) throw vehiclesResult.error;
  // Acuerdos de las ventas que nacieron de este prospecto.
  const { data: leadOrders, error: leadOrdersError } = await supabase
    .from("sale_orders")
    .select("id, order_no, lead_quote_id")
    .eq("dealer_id", dealerId)
    .eq("lead_id", lead.id);
  if (leadOrdersError) throw leadOrdersError;
  const leadOrderIds = (leadOrders ?? []).map(({ id: orderId }) => orderId);
  const leadAgreementsResult = leadOrderIds.length
    ? await supabase
        .from("sale_agreements")
        .select("id, sale_order_id, agreement_type, description, committed_date, status")
        .eq("dealer_id", dealerId)
        .in("sale_order_id", leadOrderIds)
        .order("committed_date", { ascending: true })
    : { data: [], error: null };
  if (leadAgreementsResult.error) throw leadAgreementsResult.error;
  const leadAgreements = leadAgreementsResult.data ?? [];
  const orderNumbers = new Map((leadOrders ?? []).map(({ id: orderId, order_no }) => [orderId, order_no]));
  const activities = activityResult.data;
  const followups = [...(pendingFollowupsResult.data ?? []), ...(historyFollowupsResult.data ?? [])]
    .sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at));
  const nextFollowup = followups.filter(({ status }) => status === "pending")
    .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];
  const followupAssigneeIds = new Set(followups.flatMap(({ assigned_to }) => assigned_to ? [assigned_to] : []));
  const assignees = sameDealerProfiles.filter((profile) =>
    isLeadAssignee(profile, dealerId) || profile.id === lead.assigned_to || followupAssigneeIds.has(profile.id)
  );
  const profileNames = new Map(sameDealerProfiles.map((profile) => [profile.id, profile.full_name]));
  const stages = (pipelineResult.data ?? []) as LeadStageConfig[];
  const stageLabels = Object.fromEntries(stages.map(({ stage_key, label }) => [stage_key, label]));
  const sourceLabels = new Map<string, string>(LEAD_SOURCE_OPTIONS);
  const currentStage = stages.find(({ stage_key }) => stage_key === lead.stage);

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <Button asChild variant="ghost" size="sm" className="mb-1 -ml-3">
            <Link href={archived ? "/leads?archived=1" : "/leads"}>← Volver al pipeline</Link>
          </Button>
          <h1 className="truncate text-2xl font-semibold">{lead.name}</h1>
          <p className="text-sm text-muted-foreground">
            {currentStage?.label ?? lead.stage} · {sourceLabels.get(lead.source) ?? lead.source}
          </p>
          {currentStage?.category === "lost" && lead.lost_reason ? (
            <p className="mt-1 text-sm"><span className="font-medium">Motivo de pérdida:</span> {lead.lost_reason}</p>
          ) : null}
        </div>
        <LeadArchiveControl leadId={lead.id} archived={archived} />
      </div>

      {archived ? (
        <Card>
          <CardHeader>
            <CardTitle>Prospecto archivado</CardTitle>
            <CardDescription>
              {lead.archived_at ? `Archivado el ${formatDateTime(lead.archived_at)}` : "Este prospecto fue archivado."}
              {lead.archived_by ? ` por ${profileNames.get(lead.archived_by) ?? "un usuario del equipo"}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-2 text-sm sm:grid-cols-2">
            <p>Teléfono: {lead.phone || "—"}</p>
            <p>Correo: {lead.email || "—"}</p>
            <p>Interés: {[lead.interest_make, lead.interest_model].filter(Boolean).join(" ") || "—"}</p>
            <p>Responsable: {lead.assigned_to ? profileNames.get(lead.assigned_to) ?? "Usuario" : "Sin responsable"}</p>
            <p>Presupuesto: {fmtMoney(lead.budget, lead.budget_currency)}</p>
            <p>Oferta: {fmtMoney(lead.amount, lead.amount_currency)}</p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Información del prospecto</CardTitle>
            <CardDescription>Los vendedores del concesionario comparten esta ficha; el responsable organiza el seguimiento.</CardDescription>
          </CardHeader>
          <CardContent>
            <LeadForm lead={lead} assignees={assignees} currentUserId={session.user.id} />
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Seguimiento</CardTitle>
            <CardDescription>
              {nextFollowup
                ? `Próxima acción: ${new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(new Date(nextFollowup.scheduled_at))}`
                : "Sin acciones pendientes."}
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm"><Link href="/agenda">Abrir agenda</Link></Button>
        </CardHeader>
        <CardContent className="space-y-4">
          {!archived ? <LeadFollowupForm leadId={lead.id} assignees={assignees} currentUserId={session.user.id} /> : null}
          <LeadFollowupList
            followups={followups}
            profiles={assignees}
            now={new Date().toISOString()}
            allowActions={!archived}
          />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="pt-6">
          <LeadVehicleQuotes
            leadId={lead.id}
            vehicles={vehiclesResult.data ?? []}
            quotes={quotesResult.data ?? []}
            saleOrders={(leadOrders ?? []).flatMap(({ id: orderId, order_no, lead_quote_id }) => lead_quote_id ? [{ id: orderId, order_no, lead_quote_id }] : [])}
            allowActions={!archived}
            defaultValidUntil={addCalendarDays(santoDomingoDate(), 14)}
          />
        </CardContent>
      </Card>
      {leadOrderIds.length ? (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Acuerdos de la venta</CardTitle>
              <CardDescription>Compromisos pactados con el cliente en {leadOrders?.map(({ order_no }) => order_no).join(", ")}.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm"><Link href={`/agreements?order=${leadOrderIds[0]}`}>Registrar acuerdo</Link></Button>
          </CardHeader>
          <CardContent>
            {leadAgreements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin acuerdos registrados.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {leadAgreements.map((agreement) => (
                  <li key={agreement.id} className="flex flex-wrap items-start justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="font-medium">{AGREEMENT_TYPE_LABELS[agreement.agreement_type as AgreementType] ?? agreement.agreement_type} · {orderNumbers.get(agreement.sale_order_id) ?? "Venta"}</p>
                      <p className="whitespace-pre-line text-muted-foreground">{agreement.description}</p>
                    </div>
                    <p className="text-right">{agreement.committed_date}<br /><span className="text-muted-foreground">{AGREEMENT_STATUS_LABELS[agreement.status] ?? agreement.status}</span></p>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}
      <LeadActivity
        leadId={lead.id}
        activities={activities ?? []}
        profiles={sameDealerProfiles.map(({ id, full_name }) => ({ id, full_name }))}
        stageLabels={stageLabels}
        allowNotes={!archived}
      />
    </main>
  );
}
