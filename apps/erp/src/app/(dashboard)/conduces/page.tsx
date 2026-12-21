import { redirect } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent } from "@autiva/ui/components";
import { applyExitFilters, parseExitFilters } from "@/lib/vehicle-exit-filters";
import { vehicleExitState } from "@/lib/vehicle-exits";
import { ConducesTable, type ConduceRow } from "./conduces-table";

export default async function ConducesPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await props.searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) redirect("/unauthorized");
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const filters = parseExitFilters(params);
  const nowIso = new Date().toISOString();
  const canEdit = permissions.has("inventory.exits");

  // La búsqueda por vehículo se resuelve primero a ids, porque el filtro «o» no cruza tablas.
  let vehicleIds: string[] = [];
  if (filters.q) {
    const { data: found } = await supabase
      .from("vehicles")
      .select("id")
      .eq("dealer_id", dealerId)
      .or(`stock_no.ilike.%${filters.q}%,vin.ilike.%${filters.q}%,make.ilike.%${filters.q}%,model.ilike.%${filters.q}%`)
      .limit(200);
    vehicleIds = (found ?? []).map((vehicle) => vehicle.id);
  }

  let query = supabase
    .from("vehicle_exits")
    .select(
      "id, conduce_no, vehicle_id, reason, customer_name, driver_name, out_at, returned_at, expected_return_at, odometer_out, odometer_in, fuel_out, fuel_in, voided_at, void_reason, signed_at, sale_order_id, from_location, to_location, handed_over_by, received_by, return_received_by, vehicles(id, stock_no, make, model, year)",
      { count: "exact" }
    )
    .eq("dealer_id", dealerId);
  if (filters.q) {
    const terms = [`conduce_no.ilike.%${filters.q}%`, `customer_name.ilike.%${filters.q}%`, `driver_name.ilike.%${filters.q}%`];
    if (vehicleIds.length) terms.push(`vehicle_id.in.(${vehicleIds.join(",")})`);
    query = query.or(terms.join(","));
  }
  query = applyExitFilters(query, filters, nowIso);

  const [{ data, count, error }, { count: outNow }, { count: overdue }, { data: workshops }] = await Promise.all([
    query.order("out_at", { ascending: false }).range((filters.page - 1) * filters.size, filters.page * filters.size - 1),
    supabase.from("vehicle_exits").select("id", { count: "exact", head: true })
      .eq("dealer_id", dealerId).is("returned_at", null).is("voided_at", null),
    supabase.from("vehicle_exits").select("id", { count: "exact", head: true })
      .eq("dealer_id", dealerId).is("returned_at", null).is("voided_at", null).lt("expected_return_at", nowIso),
    supabase.from("workshops").select("id, name, kind").eq("dealer_id", dealerId).eq("is_active", true).order("name")
  ]);
  if (error) throw new Error(error.message);

  const rows: ConduceRow[] = (data ?? []).map((row) => ({
    id: row.id,
    conduce_no: row.conduce_no,
    vehicle_id: row.vehicle_id,
    vehicle_label: row.vehicles ? `${row.vehicles.stock_no} · ${row.vehicles.make} ${row.vehicles.model}${row.vehicles.year ? ` ${row.vehicles.year}` : ""}` : "-",
    reason: row.reason,
    customer_name: row.customer_name,
    driver_name: row.driver_name,
    out_at: row.out_at,
    returned_at: row.returned_at,
    expected_return_at: row.expected_return_at,
    odometer_out: row.odometer_out,
    odometer_in: row.odometer_in,
    fuel_out: row.fuel_out,
    fuel_in: row.fuel_in,
    void_reason: row.void_reason,
    signed_at: row.signed_at,
    sale_order_id: row.sale_order_id,
    from_location: row.from_location,
    to_location: row.to_location,
    handed_over_by: row.handed_over_by,
    received_by: row.received_by,
    return_received_by: row.return_received_by,
    state: vehicleExitState(row)
  }));

  return (
    <div>
      <PageHeader title="Conduces" description="Salidas de vehículos del dealer: pruebas de manejo, entregas, salidas externas y traslados a taller, pintura u otra ubicación" />
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Vehículos fuera ahora</p>
            <p className="text-2xl font-semibold">{outNow ?? 0}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-sm text-muted-foreground">Atrasados</p>
            <p className={`text-2xl font-semibold ${(overdue ?? 0) > 0 ? "text-destructive" : ""}`}>{overdue ?? 0}</p>
          </CardContent>
        </Card>
      </div>
      <ConducesTable
        data={rows}
        totalCount={count ?? 0}
        filters={{ state: filters.state, reason: filters.reason, from: filters.from, to: filters.to }}
        canEdit={canEdit}
        workshops={workshops ?? []}
        canVoid={["owner", "admin", "manager"].includes(session.profile.role)}
      />
    </div>
  );
}
