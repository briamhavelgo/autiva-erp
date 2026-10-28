import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, type LeadStage } from "@autiva/database";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { KanbanBoard } from "@/components/kanban-board";

const STAGES = [
  ["new", "Nuevo"],
  ["contacted", "Contactado"],
  ["qualified", "Calificado"],
  ["proposal", "Propuesta"],
  ["negotiation", "Negociación"],
  ["won", "Ganado"],
  ["lost", "Perdido"]
] as const;

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; page?: string }> }) {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const params = await searchParams;
  const q = (params.q ?? "").trim();
  const stage = STAGES.find(([value]) => value === params.stage)?.[0] as LeadStage | undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const pageSize = 100;

  let leadsQuery = supabase
    .from("leads")
    .select("id, stage, name, phone, email, interest_make, interest_model, budget, amount", { count: "exact" })
    .order("created_at", { ascending: false });
  if (q) {
    const term = q.replace(/[%,()]/g, " ");
    leadsQuery = leadsQuery.or(`name.ilike.%${term}%,phone.ilike.%${term}%,email.ilike.%${term}%,interest_make.ilike.%${term}%,interest_model.ilike.%${term}%`);
  }
  if (stage) leadsQuery = leadsQuery.eq("stage", stage);
  const { data: leads, count, error } = await leadsQuery.range((page - 1) * pageSize, page * pageSize - 1);
  if (error) throw error;
  const totalPages = Math.max(1, Math.ceil((count ?? 0) / pageSize));
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (stage) query.set("stage", stage);
  const pageHref = (value: number) => {
    const next = new URLSearchParams(query);
    next.set("page", String(value));
    return `/leads?${next.toString()}`;
  };

  return (
    <div>
      <PageHeader title="Pipeline de ventas" description="Arrastra los leads entre etapas o cámbialas con el selector." createHref="/leads/new" createLabel="Nuevo lead" />
      <form method="get" className="mb-4 flex flex-wrap items-end gap-2 rounded-lg border bg-card p-3">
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
              {STAGES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <Button type="submit">Filtrar</Button>
        {q || stage ? <Button asChild variant="outline"><Link href="/leads">Limpiar</Link></Button> : null}
      </form>
      {(count ?? 0) > pageSize ? <p className="mb-3 text-xs text-muted-foreground">Mostrando página {page} de {totalPages} ({count} leads).</p> : null}
      <KanbanBoard leads={leads ?? []} />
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
