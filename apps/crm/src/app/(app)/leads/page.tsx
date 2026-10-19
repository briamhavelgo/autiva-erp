import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { KanbanBoard } from "@/components/kanban-board";

export default async function LeadsPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: leads, count } = await supabase
    .from("leads")
    .select("id, stage, name, phone, email, interest_make, interest_model, budget, amount", { count: "exact" })
    .order("created_at", { ascending: false })
    .limit(300);

  return (
    <div>
      <PageHeader title="Pipeline de ventas" description="Arrastra los leads entre etapas o cámbialas con el selector." createHref="/leads/new" createLabel="Nuevo lead" />
      {(count ?? 0) > 300 ? (
        <p className="mb-3 text-xs text-muted-foreground">Mostrando los 300 leads más recientes de {count}. La paginación del pipeline queda pendiente.</p>
      ) : null}
      <KanbanBoard leads={leads ?? []} />
    </div>
  );
}
