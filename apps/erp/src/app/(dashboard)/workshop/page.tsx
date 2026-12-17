import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { OPEN_REPAIR_STATUSES, buildWorkshopVehicleRows, type WorkshopVehicleInfo } from "@/lib/workshop-vehicles";
import { WorkshopClient } from "./workshop-client";

/** Los conduces de taller ya devueltos se muestran por este número de días hacia atrás. */
const HISTORY_DAYS = 90;

export default async function WorkshopPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const now = new Date();
  const historySince = new Date(now.getTime() - HISTORY_DAYS * 86_400_000).toISOString();

  const [{ data: orders }, { data: vehicles }, { data: mechanics }, { data: items }, { data: workshops }, { data: branches }, { data: openExits }, { data: workshopExits }, { data: openOrders }] = await Promise.all([
    supabase.from("repair_orders").select("*, vehicles(make, model, year, stock_no, vin)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year, vin").not("status", "in", "(sold,reserved,returned)"),
    supabase.from("profiles").select("id, full_name").eq("role", "mechanic"),
    supabase.from("repair_order_items").select("*, repair_orders(ro_no)").order("created_at", { ascending: false }).limit(50),
    supabase.from("workshops").select("id, name, kind, contact_name, phone, email, address, specialty, notes, branch_id, is_active").order("name"),
    supabase.from("branches").select("id, name").order("name"),
    // Conduces abiertos hacia un taller: dan los vehículos que hay adentro de cada uno.
    supabase.from("vehicle_exits").select("workshop_id").not("workshop_id", "is", null).is("returned_at", null).is("voided_at", null),
    // Vehículos en talleres: conduces de taller o pintura abiertos o devueltos hace poco.
    supabase
      .from("vehicle_exits")
      .select("id, conduce_no, vehicle_id, reason, workshop_id, to_location, out_at, expected_return_at, returned_at, odometer_out, vehicles(stock_no, make, model, year, vin)")
      .in("reason", ["workshop", "paint"])
      .is("voided_at", null)
      .or(`returned_at.is.null,returned_at.gte.${historySince}`)
      .order("out_at", { ascending: false })
      .limit(500),
    supabase
      .from("repair_orders")
      .select("id, ro_no, vehicle_id, status, entered_at, promise_date, vehicles(stock_no, make, model, year, vin), repair_order_mechanics(mechanic_id)")
      .in("status", [...OPEN_REPAIR_STATUSES])
      .order("entered_at", { ascending: false })
      .limit(500)
  ]);

  const branchNames = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const insideByWorkshop = new Map<string, number>();
  for (const exit of openExits ?? []) {
    if (exit.workshop_id) insideByWorkshop.set(exit.workshop_id, (insideByWorkshop.get(exit.workshop_id) ?? 0) + 1);
  }

  // Vehículos en talleres: se arma una fila por vehículo con su conduce de taller y su orden de reparación abierta.
  const mechanicNames = new Map((mechanics ?? []).map((m) => [m.id, m.full_name ?? "Sin nombre"]));
  const vehicleInfo = new Map<string, WorkshopVehicleInfo>();
  for (const record of [...(workshopExits ?? []), ...(openOrders ?? [])]) {
    if (record.vehicles) vehicleInfo.set(record.vehicle_id, record.vehicles);
  }
  const mechanicsByOrder = new Map(
    (openOrders ?? []).map((order) => [
      order.id,
      (order.repair_order_mechanics ?? []).map((link) => ({ id: link.mechanic_id, name: mechanicNames.get(link.mechanic_id) ?? "Sin nombre" }))
    ])
  );
  // Conduce de taller o pintura abierto por vehículo, para mostrarlo y cerrarlo desde la orden.
  const openExitByVehicle = new Map<string, NonNullable<typeof workshopExits>[number]>();
  for (const exit of workshopExits ?? []) {
    if (!exit.returned_at) openExitByVehicle.set(exit.vehicle_id, exit);
  }
  const workshopVehicles = buildWorkshopVehicleRows({
    exits: workshopExits ?? [],
    orders: openOrders ?? [],
    vehicles: vehicleInfo,
    workshops: new Map((workshops ?? []).map((w) => [w.id, { name: w.name, kind: w.kind }])),
    mechanicsByOrder,
    now
  });

  const vehicleOptions = (vehicles ?? []).map((v) => ({
    id: v.id,
    label: `${v.stock_no} · ${[v.make, v.model, v.year].filter(Boolean).join(" ")} · ${v.vin}`
  }));

  return (
    <div>
      <PageHeader title="Taller" description="Órdenes de reparación, vehículos en talleres, partidas, mecánicos y talleres" />
      <WorkshopClient
        role={session.profile.role}
        orders={(orders ?? []).map((o) => ({
          id: o.id,
          vehicle_id: o.vehicle_id,
          exit_id: openExitByVehicle.get(o.vehicle_id)?.id ?? null,
          conduce_no: openExitByVehicle.get(o.vehicle_id)?.conduce_no ?? null,
          exit_out_at: openExitByVehicle.get(o.vehicle_id)?.out_at ?? null,
          exit_odometer_out: openExitByVehicle.get(o.vehicle_id)?.odometer_out ?? null,
          ro_no: o.ro_no,
          vehicle: o.vehicles ? `${o.vehicles.make} ${o.vehicles.model} ${o.vehicles.year ?? ""}` : "-",
          vin: o.vehicles?.vin ?? null,
          diagnosis: o.diagnosis,
          status: o.status
        }))}
        items={(items ?? []).map((i) => ({
          id: i.id,
          ro_no: i.repair_orders?.ro_no ?? "-",
          description: i.description,
          item_type: i.item_type,
          amount: i.amount,
          currency: i.currency
        }))}
        mechanics={(mechanics ?? []).map((m) => ({ id: m.id, full_name: m.full_name }))}
        vehicleOptions={vehicleOptions}
        workshops={(workshops ?? []).map((w) => ({
          ...w,
          branch_name: w.branch_id ? branchNames.get(w.branch_id) ?? null : null,
          vehicles_inside: insideByWorkshop.get(w.id) ?? 0
        }))}
        branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name }))}
        workshopVehicles={workshopVehicles}
        workshopFilterOptions={(workshops ?? []).map((w) => ({ id: w.id, name: w.name, kind: w.kind, is_active: w.is_active }))}
      />
    </div>
  );
}
