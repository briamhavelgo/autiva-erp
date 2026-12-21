import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import {
  filterEventReconciliationRows,
  toEventReconciliationCsv,
  type EventReconciliationRow
} from "@/lib/event-reconciliation";

export async function GET(request: Request) {
  await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const url = new URL(request.url);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("get_accounting_event_reconciliation", {
    p_from: url.searchParams.get("from") || null,
    p_to: url.searchParams.get("to") || null
  });
  if (error) {
    const forbidden = error.code === "42501";
    return new Response(
      forbidden ? "No autorizado para consultar la conciliación" : "No se pudo generar la conciliación; revisa los filtros e inténtalo de nuevo.",
      { status: forbidden ? 403 : 400, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const rows = filterEventReconciliationRows((data ?? []) as EventReconciliationRow[], url.searchParams.get("status") ?? undefined);
  const csv = toEventReconciliationCsv(rows);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("from") ?? "") ? url.searchParams.get("from") : "todos";
  const to = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("to") ?? "") ? url.searchParams.get("to") : "todos";

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="conciliacion-operativo-contable-${from}-${to}.csv"`,
      "Cache-Control": "private, no-store"
    }
  });
}
