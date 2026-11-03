import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { CalendarDays, Clock3, TrendingUp, Users } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { formatLocalDateKey, getAgendaRange, shiftAgendaDate, FOLLOWUP_TYPE_LABELS } from "@/lib/lead-followups";
import { buildLeadDashboardMonths, summarizeLeadOutcomes, type LeadStageActivity } from "@/lib/lead-dashboard";
import type { LeadStageConfig } from "@/lib/lead-pipeline";

type DashboardFollowup = {
  id: string;
  lead_id: string;
  followup_type: keyof typeof FOLLOWUP_TYPE_LABELS;
  assigned_to: string | null;
  scheduled_at: string;
  note: string | null;
  leads: { name: string; archived_at: string | null };
  lead_name: string;
  assignee_name: string;
};

function formatFollowupDate(value: string): string {
  return new Intl.DateTimeFormat("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santo_Domingo"
  }).format(new Date(value));
}

function FollowupItems({ items, emptyMessage }: { items: DashboardFollowup[]; emptyMessage: string }) {
  if (!items.length) return <p className="text-sm text-muted-foreground">{emptyMessage}</p>;

  return (
    <ul className="divide-y">
      {items.map((item) => (
        <li key={item.id} className="py-3 first:pt-0 last:pb-0">
          <Link href={`/leads/${item.lead_id}`} className="block min-h-11 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <span className="font-medium">{item.lead_name}</span>
            <span className="mt-1 block text-sm text-muted-foreground">
              {FOLLOWUP_TYPE_LABELS[item.followup_type]} · {formatFollowupDate(item.scheduled_at)} · {item.assignee_name}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default async function HomePage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return null;

  const supabase = await createSupabaseServerClient();
  const [{ data: pipeline, error: pipelineError }] = await Promise.all([
    supabase.from("dealer_lead_stages").select("stage_key, label, category, sort_order, is_default").eq("dealer_id", dealerId).order("sort_order").order("label")
  ]);
  if (pipelineError) throw pipelineError;
  const stages = (pipeline ?? []) as LeadStageConfig[];
  const stageCountsResult = await Promise.all(stages.map((stage) =>
    supabase.from("leads").select("id", { count: "exact", head: true })
      .eq("dealer_id", dealerId)
      .is("archived_at", null)
      .eq("stage", stage.stage_key)
  ));
  for (const result of stageCountsResult) if (result.error) throw result.error;
  const stageCounts = stages.map((stage, index) => ({ ...stage, count: stageCountsResult[index]?.count ?? 0 }));
  const activeLeads = stageCounts.filter(({ category }) => category === "open").reduce((sum, stage) => sum + stage.count, 0);
  const maxStageCount = Math.max(1, ...stageCounts.map(({ count }) => count));

  const now = new Date();
  const nowIso = now.toISOString();
  const today = formatLocalDateKey(nowIso);
  const endDate = today ? shiftAgendaDate(today, 7, "day") : null;
  const upcomingEnd = endDate ? getAgendaRange(endDate, "day")?.start : null;
  if (!today || !upcomingEnd) throw new Error("Could not resolve the CRM dashboard date range");

  const followupSelect = "id, lead_id, followup_type, assigned_to, scheduled_at, note, leads!inner(name, archived_at)";
  const [overdueResult, upcomingResult] = await Promise.all([
    supabase.from("lead_followups")
      .select(followupSelect, { count: "exact" })
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .lt("scheduled_at", nowIso)
      .is("leads.archived_at", null)
      .order("scheduled_at", { ascending: true })
      .limit(5),
    supabase.from("lead_followups")
      .select(followupSelect, { count: "exact" })
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .gte("scheduled_at", nowIso)
      .lt("scheduled_at", upcomingEnd)
      .is("leads.archived_at", null)
      .order("scheduled_at", { ascending: true })
      .limit(5)
  ]);
  if (overdueResult.error) throw overdueResult.error;
  if (upcomingResult.error) throw upcomingResult.error;

  const months = buildLeadDashboardMonths(now);
  const outcomeStageKeys = stages.filter(({ category }) => category !== "open").map(({ stage_key }) => stage_key);
  const outcomeActivities: LeadStageActivity[] = [];
  if (outcomeStageKeys.length && months[0] && months.at(-1)) {
    const pageSize = 1000;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("lead_activities")
        .select("created_at, old_stage, new_stage")
        .eq("dealer_id", dealerId)
        .eq("activity_type", "stage_changed")
        .in("new_stage", outcomeStageKeys)
        .gte("created_at", months[0].start)
        .lt("created_at", months.at(-1)!.end)
        .order("created_at")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      outcomeActivities.push(...(data ?? []));
      if ((data?.length ?? 0) < pageSize) break;
    }
  }
  const outcomes = summarizeLeadOutcomes(months, outcomeActivities, stages);
  const currentMonth = outcomes.at(-1);
  if (!currentMonth) throw new Error("No CRM dashboard months available");

  const followups = [...(overdueResult.data ?? []), ...(upcomingResult.data ?? [])];
  const assigneeIds = [...new Set(followups.flatMap(({ assigned_to }) => assigned_to ? [assigned_to] : []))];
  const { data: assignees, error: assigneesError } = assigneeIds.length
    ? await supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId).in("id", assigneeIds)
    : { data: [], error: null };
  if (assigneesError) throw assigneesError;
  const assigneeNames = new Map((assignees ?? []).map(({ id, full_name }) => [id, full_name]));
  const mapFollowups = (rows: typeof followups) => rows.map((row) => ({
    ...row,
    lead_name: row.leads.name,
    assignee_name: assigneeNames.get(row.assigned_to ?? "") ?? "Sin responsable"
  }));
  const overdue = mapFollowups(overdueResult.data ?? []);
  const upcoming = mapFollowups(upcomingResult.data ?? []);
  const cards = [
    { label: "Prospectos activos", value: String(activeLeads), icon: Users, tone: "text-primary bg-primary/10" },
    { label: "Seguimientos vencidos", value: String(overdueResult.count ?? 0), icon: Clock3, tone: "text-warning bg-warning/10" },
    { label: "Próximos 7 días", value: String(upcomingResult.count ?? 0), icon: CalendarDays, tone: "text-info bg-info/10" },
    { label: "Resultados del mes", value: `${currentMonth.won} ganados · ${currentMonth.lost} perdidos`, icon: TrendingUp, tone: "text-success bg-success/10" }
  ];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <PageHeader
        title="Resumen comercial"
        description={`Bienvenido, ${session.user.full_name} · ${session.dealer?.name ?? "Concesionario"}`}
        createHref="/leads/new"
        createLabel="Nuevo prospecto"
      />

      <section className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2 xl:grid-cols-4" aria-label="Indicadores comerciales">
        {cards.map(({ label, value, icon: Icon, tone }) => (
          <Card key={label}>
            <CardContent className="flex min-h-24 items-center gap-3 p-4">
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0">
                <span className="block text-sm text-muted-foreground">{label}</span>
                <span className="mt-1 block font-semibold tabular-nums">{value}</span>
              </span>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-none tracking-tight">Pipeline por etapa</h2>
            <CardDescription>{activeLeads} prospectos en etapas abiertas. Selecciona una etapa para abrir su pipeline.</CardDescription>
          </CardHeader>
          <CardContent>
            {stageCounts.length ? (
              <ul className="space-y-4">
                {stageCounts.map((stage) => (
                  <li key={stage.stage_key}>
                    <Link href={`/leads?stage=${encodeURIComponent(stage.stage_key)}`} className="group block rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <span className="mb-1 flex items-center justify-between gap-3 text-sm">
                        <span className="font-medium group-hover:underline">{stage.label}</span>
                        <span className="tabular-nums text-muted-foreground">{stage.count}</span>
                      </span>
                      <span className="block h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round((stage.count / maxStageCount) * 100)}%` }} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-muted-foreground">Configura las etapas del pipeline para comenzar.</p>}
            <Button asChild variant="outline" className="mt-5"><Link href="/leads">Abrir pipeline</Link></Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-none tracking-tight">Seguimientos vencidos</h2>
            <CardDescription>{overdueResult.count ?? 0} pendientes con fecha anterior, en prospectos activos.</CardDescription>
          </CardHeader>
          <CardContent>
            <FollowupItems items={overdue} emptyMessage="No hay seguimientos vencidos." />
          </CardContent>
        </Card>
      </div>

      <div className="grid min-w-0 gap-4 xl:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-none tracking-tight">Resultados por mes</h2>
            <CardDescription>Entradas a etapas Ganado/Perdido registradas en seis meses. No son ventas facturadas ni cobros.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">Prospectos que pasaron a Ganado o Perdido durante cada mes</caption>
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th scope="col" className="py-2 pr-3 font-medium">Mes</th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">Ganados</th>
                    <th scope="col" className="py-2 pl-3 text-right font-medium">Perdidos</th>
                  </tr>
                </thead>
                <tbody>
                  {outcomes.map((outcome) => (
                    <tr key={outcome.key} className="border-b last:border-0">
                      <th scope="row" className="py-2 pr-3 text-left font-medium capitalize">{outcome.label}</th>
                      <td className="px-3 py-2 text-right tabular-nums">{outcome.won}</td>
                      <td className="py-2 pl-3 text-right tabular-nums">{outcome.lost}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-none tracking-tight">Próximos 7 días</h2>
            <CardDescription>{upcomingResult.count ?? 0} seguimientos pendientes en prospectos activos.</CardDescription>
          </CardHeader>
          <CardContent>
            <FollowupItems items={upcoming} emptyMessage="No hay seguimientos próximos." />
            <Button asChild variant="outline" className="mt-5"><Link href="/agenda">Abrir agenda</Link></Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
