import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { LeadFollowupList } from "@/components/lead-followup-list";
import { isLeadAssignee } from "@/lib/lead-validation";
import { formatLocalDateKey, getAgendaRange, shiftAgendaDate } from "@/lib/lead-followups";

type View = "day" | "week";
type FollowupRow = {
  id: string;
  lead_id: string;
  followup_type: "call" | "visit" | "test_drive" | "delivery" | "task";
  assigned_to: string | null;
  scheduled_at: string;
  status: "pending" | "completed" | "cancelled";
  note: string | null;
};

function dateLabel(value: string, options: Intl.DateTimeFormatOptions = { dateStyle: "full" }): string {
  return new Intl.DateTimeFormat("es-DO", { ...options, timeZone: "America/Santo_Domingo" }).format(new Date(value));
}

function agendaHref(date: string, view: View, assigneeId: string): string {
  const query = new URLSearchParams({ date, view });
  if (assigneeId) query.set("assigned_to", assigneeId);
  return `/agenda?${query.toString()}`;
}

export default async function AgendaPage({
  searchParams
}: {
  searchParams: Promise<{ date?: string; view?: string; assigned_to?: string }>;
}) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return null;

  const params = await searchParams;
  const view: View = params.view === "week" ? "week" : "day";
  const today = formatLocalDateKey(new Date().toISOString())!;
  const date = getAgendaRange(params.date ?? today, view) ? params.date ?? today : today;
  const range = getAgendaRange(date, view)!;
  const now = new Date().toISOString();
  const supabase = await createSupabaseServerClient();

  const { data: profiles, error: profilesError } = await supabase.from("profiles")
    .select("id, dealer_id, full_name, role, is_active")
    .eq("dealer_id", dealerId)
    .order("full_name");
  if (profilesError) throw profilesError;
  const team = profiles ?? [];
  const selectedAssignee = team.some((profile) => profile.id === params.assigned_to && isLeadAssignee(profile, dealerId))
    ? params.assigned_to!
    : "";

  // shortcut: show at most 200 period and 100 overdue/nearby rows; paginate if a dealer exceeds these limits.
  let periodQuery = supabase.from("lead_followups")
    .select("id, lead_id, followup_type, assigned_to, scheduled_at, status, note")
    .eq("dealer_id", dealerId)
    .gte("scheduled_at", range.start)
    .lt("scheduled_at", range.end)
    .order("scheduled_at", { ascending: true })
    .limit(200);
  if (selectedAssignee) periodQuery = periodQuery.eq("assigned_to", selectedAssignee);

  let overdueQuery = supabase.from("lead_followups")
    .select("id, lead_id, followup_type, assigned_to, scheduled_at, status, note")
    .eq("dealer_id", dealerId)
    .eq("status", "pending")
    .lt("scheduled_at", range.start)
    .lt("scheduled_at", now)
    .order("scheduled_at", { ascending: true })
    .limit(100);
  if (selectedAssignee) overdueQuery = overdueQuery.eq("assigned_to", selectedAssignee);

  const upcomingRangeStartDate = shiftAgendaDate(date, 1, "day");
  const upcomingRangeEndDate = shiftAgendaDate(date, 8, "day");
  const upcomingRangeStart = view === "day" && upcomingRangeStartDate ? getAgendaRange(upcomingRangeStartDate, "day") : null;
  const upcomingRangeEnd = view === "day" && upcomingRangeEndDate ? getAgendaRange(upcomingRangeEndDate, "day") : null;
  let upcomingQuery = view === "day" && upcomingRangeStart && upcomingRangeEnd
    ? supabase.from("lead_followups")
      .select("id, lead_id, followup_type, assigned_to, scheduled_at, status, note")
      .eq("dealer_id", dealerId)
      .eq("status", "pending")
      .gte("scheduled_at", upcomingRangeStart.start)
      .lt("scheduled_at", upcomingRangeEnd.start)
      .order("scheduled_at", { ascending: true })
      .limit(100)
    : null;
  if (upcomingQuery && selectedAssignee) upcomingQuery = upcomingQuery.eq("assigned_to", selectedAssignee);

  const [periodResult, overdueResult, upcomingResult] = await Promise.all([
    periodQuery,
    overdueQuery,
    upcomingQuery ?? Promise.resolve({ data: [], error: null })
  ]);
  if (periodResult.error) throw periodResult.error;
  if (overdueResult.error) throw overdueResult.error;
  if (upcomingResult.error) throw upcomingResult.error;

  const period = (periodResult.data ?? []) as FollowupRow[];
  const overdue = (overdueResult.data ?? []) as FollowupRow[];
  const upcoming = (upcomingResult.data ?? []) as FollowupRow[];
  const allRows = [...period, ...overdue, ...upcoming];
  const leadIds = [...new Set(allRows.map(({ lead_id }) => lead_id))];
  const { data: leads, error: leadsError } = leadIds.length
    ? await supabase.from("leads").select("id, name, archived_at").eq("dealer_id", dealerId).in("id", leadIds)
    : { data: [], error: null };
  if (leadsError) throw leadsError;
  const leadNames = new Map((leads ?? []).map(({ id, name }) => [id, name]));
  const activeLeadIds = new Set((leads ?? []).filter(({ archived_at }) => archived_at === null).map(({ id }) => id));
  const withLeadNames = (rows: FollowupRow[]) => rows
    .filter(({ lead_id }) => activeLeadIds.has(lead_id))
    .map((row) => ({ ...row, lead_name: leadNames.get(row.lead_id) }));

  const grouped = new Map<string, FollowupRow[]>();
  for (const row of period) {
    const key = formatLocalDateKey(row.scheduled_at) ?? date;
    grouped.set(key, [...(grouped.get(key) ?? []), row]);
  }
  const groupNames = [...grouped.keys()].sort();
  const startLabel = dateLabel(range.start);
  const endLabel = dateLabel(new Date(Date.parse(range.end) - 1).toISOString());
  const prevDate = shiftAgendaDate(date, -1, view) ?? date;
  const nextDate = shiftAgendaDate(date, 1, view) ?? date;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-4">
      <PageHeader title="Agenda" description="Seguimientos y citas del equipo comercial." />
      <Card>
        <CardContent className="flex flex-wrap items-end justify-between gap-4 p-4">
          <form action="/agenda" className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1.5">
              <label htmlFor="agenda-date" className="text-sm font-medium">Fecha</label>
              <input id="agenda-date" name="date" type="date" defaultValue={date} className="h-9 rounded-md border bg-background px-3 text-sm" />
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="agenda-view" className="text-sm font-medium">Vista</label>
              <Select name="view" defaultValue={view}>
                <SelectTrigger id="agenda-view" className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="day">Día</SelectItem>
                  <SelectItem value="week">Semana</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <label htmlFor="agenda-assignee" className="text-sm font-medium">Responsable</label>
              <Select name="assigned_to" defaultValue={selectedAssignee || "all"}>
                <SelectTrigger id="agenda-assignee" className="w-48"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todo el equipo</SelectItem>
                  {team.filter((profile) => isLeadAssignee(profile, dealerId)).map((profile) => (
                    <SelectItem key={profile.id} value={profile.id}>{profile.full_name || "Usuario"}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" variant="outline">Aplicar</Button>
          </form>
          <nav aria-label="Navegar agenda" className="flex items-center gap-2">
            <Button asChild variant="outline" size="sm"><Link href={agendaHref(prevDate, view, selectedAssignee)} aria-label="Periodo anterior">←</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={agendaHref(today, view, selectedAssignee)}>Hoy</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href={agendaHref(nextDate, view, selectedAssignee)} aria-label="Periodo siguiente">→</Link></Button>
          </nav>
        </CardContent>
      </Card>

      <section aria-labelledby="agenda-period-title" className="space-y-3">
        <div>
          <h2 id="agenda-period-title" className="text-lg font-semibold">{view === "day" ? startLabel : `${startLabel} – ${endLabel}`}</h2>
          <p className="text-sm text-muted-foreground">{view === "day" ? "Agenda del día" : "Agenda de la semana"}</p>
        </div>
        {groupNames.length ? groupNames.map((day) => (
          <section key={day} className="space-y-2" aria-label={dateLabel(`${day}T12:00:00`)}>
            {view === "week" ? <h3 className="text-sm font-semibold">{dateLabel(`${day}T12:00:00`)}</h3> : null}
            <LeadFollowupList followups={withLeadNames(grouped.get(day) ?? [])} profiles={team} now={now} showLead />
          </section>
        )) : <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">No hay citas ni seguimientos para este periodo.</p>}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Vencidos anteriores al periodo</CardTitle>
          <CardDescription>Seguimientos pendientes con fecha anterior al inicio de esta vista.</CardDescription>
        </CardHeader>
        <CardContent>
          <LeadFollowupList followups={withLeadNames(overdue)} profiles={team} now={now} showLead emptyMessage="No hay seguimientos vencidos anteriores a este periodo." />
        </CardContent>
      </Card>

      {view === "day" ? (
        <Card>
          <CardHeader>
            <CardTitle>Próximos 7 días</CardTitle>
            <CardDescription>Seguimientos pendientes después de la fecha seleccionada.</CardDescription>
          </CardHeader>
          <CardContent>
            <LeadFollowupList followups={withLeadNames(upcoming)} profiles={team} now={now} showLead emptyMessage="No hay seguimientos próximos." />
          </CardContent>
        </Card>
      ) : null}
    </main>
  );
}
