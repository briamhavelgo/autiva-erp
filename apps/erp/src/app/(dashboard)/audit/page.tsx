import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { AuditTable } from "./audit-table";

export default async function AuditPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: logs } = await supabase
    .from("audit_logs")
    .select("*, profiles(full_name)")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader title="Bitácora de auditoría" description="Registro inmutable de acciones sobre el tenant" />
      <AuditTable
        data={(logs ?? []).map((l) => ({
          id: l.id,
          created_at: l.created_at,
          action: l.action,
          entity: l.entity,
          entity_id: l.entity_id,
          meta: l.meta ? JSON.stringify(l.meta) : "-",
          actor: l.profiles?.full_name ?? null
        }))}
      />
    </div>
  );
}
