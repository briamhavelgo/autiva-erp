import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { getPermissions } from "@/lib/user-permissions";
import { EXIT_BLOCKED_STATUSES } from "@/lib/vehicle-exits";
import { VEHICLE_SEARCH_LIMIT, cleanVehicleSearch, toExitVehicleOptions } from "@/lib/vehicle-exit-search";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Vehículos del dealer que pueden salir en un conduce, filtrados por stock, VIN (o un fragmento), marca o modelo.
 * Solo para quien puede registrar conduces. Devuelve los primeros resultados y marca los que ya tienen una salida abierta.
 */
export async function GET(request: Request) {
  const session = await requireActiveDealer();
  if (!(await getPermissions()).has("inventory.exits")) {
    return Response.json({ error: "No autorizado" }, { status: 403, headers: NO_STORE });
  }
  const dealerId = session.profile.dealer_id!;
  const q = cleanVehicleSearch(new URL(request.url).searchParams.get("q"));
  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("vehicles")
    .select("id, stock_no, vin, make, model, year, status")
    .eq("dealer_id", dealerId)
    .not("status", "in", `(${EXIT_BLOCKED_STATUSES.join(",")})`)
    .order("stock_no")
    .limit(VEHICLE_SEARCH_LIMIT);
  if (q) query = query.or(`stock_no.ilike.%${q}%,vin.ilike.%${q}%,make.ilike.%${q}%,model.ilike.%${q}%`);
  const { data: vehicles, error } = await query;
  if (error) return Response.json({ error: "No se pudo buscar vehículos." }, { status: 500, headers: NO_STORE });

  const ids = (vehicles ?? []).map((vehicle) => vehicle.id);
  const busy = new Set<string>();
  if (ids.length) {
    const { data: open, error: openError } = await supabase
      .from("vehicle_exits")
      .select("vehicle_id")
      .eq("dealer_id", dealerId)
      .in("vehicle_id", ids)
      .is("returned_at", null)
      .is("voided_at", null);
    if (openError) return Response.json({ error: "No se pudo buscar vehículos." }, { status: 500, headers: NO_STORE });
    for (const exit of open ?? []) busy.add(exit.vehicle_id);
  }

  return Response.json({ vehicles: toExitVehicleOptions(vehicles ?? [], busy) }, { headers: NO_STORE });
}
