import { redirect } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, type VehicleTrackingStage } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { PageHeader } from "@/components/page-header";
import { latestTrackingStage } from "@/lib/vehicle-tracking";
import { exitDestinationLabel, exitResponsibleLabel, fetchOpenExits, isOpenExitOverdue } from "@/lib/vehicle-out";
import { InventoryTable } from "./inventory-table";
export default async function InventoryPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();

  const page = Number(searchParams?.page) || 1;
  const size = Number(searchParams?.size) || 10;
  const status = searchParams?.status ? String(searchParams.status) : null;
  const onlyOut = searchParams?.fuera === "1";
  const query = searchParams?.q
    ? String(searchParams.q).replace(/[^\p{L}\p{N} -]/gu, "").trim() || null
    : null;

  // «Fuera» = tiene un conduce abierto. Es un dato derivado: no cambia el estado ni la ubicación del vehículo.
  const { byVehicle: openExits } = await fetchOpenExits(supabase, session.profile.dealer_id!);

  let queryBuilder = admin
    .from("vehicles")
    .select(
      "id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, purchase_price, purchase_currency, cif_usd, co2_g_km, list_price, list_currency, location, description, photos, acquired_at, cif_issued_at, arrived_at",
      { count: "exact" }
    )
    .eq("dealer_id", session.profile.dealer_id!);

  if (query) {
    queryBuilder = queryBuilder.or(`stock_no.ilike.%${query}%,vin.ilike.%${query}%,make.ilike.%${query}%,model.ilike.%${query}%`);
  }
  if (status) {
    queryBuilder = queryBuilder.eq("status", status as never);
  }
  if (onlyOut) {
    // Sin vehículos fuera, un UUID nulo hace que la lista quede vacía en lugar de ignorar el filtro.
    queryBuilder = queryBuilder.in("id", openExits.size ? [...openExits.keys()] : ["00000000-0000-0000-0000-000000000000"]);
  }

  const { data: vehicles, count } = await queryBuilder
    .order("created_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);

  const ids = (vehicles ?? []).map((vehicle) => vehicle.id);
  const { data: tracking } = ids.length
    ? await supabase.from("vehicle_tracking_events").select("vehicle_id, stage").in("vehicle_id", ids)
    : { data: [] as { vehicle_id: string; stage: string }[] };

  const stagesByVehicle = new Map<string, VehicleTrackingStage[]>();
  for (const event of tracking ?? []) {
    stagesByVehicle.set(event.vehicle_id, [
      ...(stagesByVehicle.get(event.vehicle_id) ?? []),
      event.stage as VehicleTrackingStage
    ]);
  }

  const rows = (vehicles ?? []).map((vehicle) => {
    const exit = openExits.get(vehicle.id);
    return {
      ...vehicle,
      stage: latestTrackingStage(stagesByVehicle.get(vehicle.id) ?? []),
      outExit: exit
        ? {
          exitId: exit.id,
          conduceNo: exit.conduce_no,
          destination: exitDestinationLabel(exit),
          responsible: exitResponsibleLabel(exit),
          outAt: exit.out_at,
          overdue: isOpenExitOverdue(exit)
        }
        : null
    };
  });

  return (
    <div>
      <PageHeader title="Inventario" description="Vehículos, ficha técnica, costos y trazabilidad" />
      <InventoryTable data={rows as never} totalCount={count ?? 0} status={status} onlyOut={onlyOut} outCount={openExits.size} />
    </div>
  );
}
