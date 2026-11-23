import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { canViewModule } from "@/lib/permissions";
import { filterEventReconciliationRows, type EventReconciliationRow } from "@/lib/event-reconciliation";
import { EventReconciliationClient } from "./event-reconciliation-client";

type Params = Record<string, string | undefined>;

export default async function EventReconciliationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_accounting_event_reconciliation", {
    p_from: params.from || null,
    p_to: params.to || null
  });
  if (error) {
    return (
      <Card>
        <CardHeader><CardTitle>No se pudo cargar la conciliación</CardTitle></CardHeader>
        <CardContent><p className="text-sm text-muted-foreground">No fue posible consultar las operaciones para estos filtros. Verifica tus permisos e inténtalo de nuevo.</p></CardContent>
      </Card>
    );
  }
  const rows = filterEventReconciliationRows((data ?? []) as EventReconciliationRow[], params.status);

  return <EventReconciliationClient rows={rows} filters={params} />;
}
