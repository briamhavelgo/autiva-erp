import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { KanbanBoard } from "@/components/kanban-board";
import { ArchivedLeads } from "@/components/archived-leads";
import { canManageLeadPipeline, LEAD_SOURCE_OPTIONS, type LeadStageConfig } from "@/lib/lead-pipeline";

const CRM_ROLES = ["owner", "admin", "manager", "sales"] as const;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; assigned_to?: string; source?: string; page?: string; archived?: string }> }) {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const archived = params.archived === "1";

  const [{ data: pipeline, error: pipelineError }, { data: team, error: teamError }] = await Promise.all([
    supabase.from("dealer_lead_stages").select("stage_key, label, category, sort_order, is_default").eq("dealer_id", session.profile.dealer_id!).order("sort_order").order("label"),
    supabase.from("profiles").select("id, full_name").eq("dealer_id", session.profile.dealer_id!).in("role", [...CRM_ROLES])
  ]);
  if (pipelineError) throw pipelineError;
  if (teamError) throw teamError;
  const stages = (pipeline ?? []) as LeadStageConfig[];
  const stage = stages.find(({ stage_key }) => stage_key === params.stage)?.stage_key;
  const source = LEAD_SOURCE_OPTIONS.find(([key]) => key === params.source)?.[0];
  const teamMembers = team ?? [];
  const assignedTo = params.assigned_to === "__unassigned"
    ? "__unassigned"
    : teamMembers.some(({ id }) => id === params.assigned_to) ? params.assigned_to : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pageSize = 100;

  let leadsQuery = supabase
    .from("leads")
    .select("id, stage, name, phone, email, source, interest_make, interest_model, budget, budget_currency, amount, amount_currency, assigned_to, archived_at", { count: "exact" })
    .order("created_at", { ascending: false });
  leadsQuery = archived ? leadsQuery.not("archived_at", "is", null) : leadsQuery.is("archived_at", null);
  if (q) {
    const term = q.replace(/[%,()]/g, " ");
    leadsQuery = leadsQuery.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,interest_make.ilike.%${term}%,interest_model.ilike.%${term}%`);
  }
  if (stage) leadsQuery = leadsQuery.eq("stage", stage);
  if (source) leadsQuery = leadsQuery.eq("source", source);
  if (assignedTo === "__unassigned") leadsQuery = leadsQuery.is("assigned_to", null);
  else if (assignedTo) leadsQuery = leadsQuery.eq("assigned_to", assignedTo);
  const { data: leads, count, error } = await leadsQuery.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw error;

  const assignedIds = [...new Set((leads ?? []).flatMap((lead) => lead.assigned_to ? [lead.assigned_to] : []))];
  const { data: profiles, error: profilesError } = assignedIds.length
    ? await supabase.from("profiles").select("id, full_name").eq("dealer_id", session.profile.dealer_id!).in("id", assignedIds)
    : { data: [], error: null };
  if (profilesError) throw profilesError;
  const profileNames = new Map((profiles ?? []).map((profile) => [profile.id, profile.full_name]));
  const boardLeads = (leads ?? []).map((lead) => ({
    ...lead,
    assigned_to_name: lead.assigned_to ? profileNames.get(lead.assigned_to) ?? null : null
  }));

  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (stage) query.set("stage", stage);
  if (source) query.set("source", source);
  if (assignedTo) query.set("assigned_to", assignedTo);
  if (archived) query.set("archived", "1");
  const pageHref = (value: number) => {
    const next = new URLSearchParams(query);
    next.set("page", String(value));
    return `/leads?${next.toString()}`;
  };
  const stageLabels = new Map(stages.map(({ stage_key, label }) => [stage_key, label]));
  return (
    <div>
      <PageHeader
        title={archived ? "Prospectos archivados" : "Pipeline de ventas"}
        description={archived ? "Consulta y restaura prospectos archivados." : "Organiza los prospectos y comparte su seguimiento con el equipo."}
        createHref={archived ? undefined : "/leads/new"}
        createLabel="Nuevo prospecto"
      />
      <div className="mb-4 flex flex-wrap justify-end gap-2">
        {canManageLeadPipeline(session.profile.role) && !archived ? (
          <Button asChild variant="outline"><Link href="/settings/pipeline">Configurar etapas</Link></Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href={archived ? "/leads" : "/leads?archived=1"}>{archived ? "Ver pipeline" : "Ver archivados"}</Link>
        </Button>
      </div>
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
        {archived ? <input type="hidden" name="archived" value="1" /> : null}
        <div className="grid min-w-[16rem] flex-1 gap-1.5">
          <label htmlFor="lead-search" className="text-xs font-medium">Buscar leads</label>
          <Input id="lead-search" name="q" defaultValue={q} placeholder="Nombre, teléfono, email o vehículo…" />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="lead-stage" className="text-xs font-medium">Etapa</label>
          <Select name="stage" defaultValue={stage ?? "all"}>
            <SelectTrigger id="lead-stage" className="w-44" aria-label="Filtrar por etapa"><SelectValue placeholder="Todas las etapas" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las etapas</SelectItem>
              {stages.map(({ stage_key, label }) => <SelectItem key={stage_key} value={stage_key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="lead-assignee" className="text-xs font-medium">Responsable</label>
          <Select name="assigned_to" defaultValue={assignedTo ?? "all"}>
            <SelectTrigger id="lead-assignee" className="w-44" aria-label="Filtrar por responsable"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo el equipo</SelectItem>
              <SelectItem value="__unassigned">Sin responsable</SelectItem>
              {teamMembers.map(({ id, full_name }) => <SelectItem key={id} value={id}>{full_name || "Usuario"}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="lead-source" className="text-xs font-medium">Origen</label>
          <Select name="source" defaultValue={source ?? "all"}>
            <SelectTrigger id="lead-source" className="w-44" aria-label="Filtrar por origen"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los orígenes</SelectItem>
              {LEAD_SOURCE_OPTIONS.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit">Filtrar</Button>
        {q || stage || source || assignedTo ? <Button asChild variant="outline"><Link href={archived ? "/leads?archived=1" : "/leads"}>Limpiar</Link></Button> : null}
      </form>
      {(count ?? 0) > pageSize ? <p className="mb-3 text-xs text-muted-foreground">Mostrando página {page} de {totalPages} ({count} leads).</p> : null}
      {archived ? (
        <ArchivedLeads leads={(leads ?? []).map((lead) => ({
          id: lead.id,
          name: lead.name,
          phone: lead.phone,
          email: lead.email,
          stageLabel: stageLabels.get(lead.stage) ?? lead.stage,
          archivedAtLabel: lead.archived_at
            ? new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "America/Santo_Domingo" }).format(new Date(lead.archived_at))
            : ""
        }))} />
      ) : <KanbanBoard leads={boardLeads} stages={stages} />}
      {totalPages > 1 ? (
        <nav className="mt-4 flex items-center justify-between gap-3 text-sm" aria-label="Paginación de leads">
          <Button asChild variant="outline" disabled={page <= 1}>
            <Link href={page > 1 ? pageHref(page - 1) : pageHref(page)}>Anterior</Link>
          </Button>
          <span className="text-muted-foreground">Página {page} de {totalPages}</span>
          <Button asChild variant="outline" disabled={page >= totalPages}>
            <Link href={page < totalPages ? pageHref(page + 1) : pageHref(page)}>Siguiente</Link>
          </Button>
        </nav>
      ) : null}
    </div>
  );
}
