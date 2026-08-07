import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { PageHeader } from "@/components/page-header";
import { KanbanBoard } from "@/components/kanban-board";

export default async function LeadsPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: leads } = await supabase
    .from("leads")
    .select("id, stage, name, phone, email, interest_make, interest_model, budget, amount")
    .order("created_at", { ascending: false })
    .limit(300);

  return (
    <div>
      <PageHeader title="Pipeline de ventas" description="Arrastra los leads entre etapas o cámbialas con el selector." createHref="/leads/new" createLabel="Nuevo lead" />
      <KanbanBoard leads={leads ?? []} />
    </div>
  );
}
