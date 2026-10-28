import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { WorkshopClient } from "./workshop-client";

export default async function WorkshopPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: orders }, { data: vehicles }, { data: mechanics }, { data: items }] = await Promise.all([
    supabase.from("repair_orders").select("*, vehicles(make, model, year, stock_no, vin)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year, vin").not("status", "in", "(sold,reserved,returned)"),
    supabase.from("profiles").select("id, full_name").eq("role", "mechanic"),
    supabase.from("repair_order_items").select("*, repair_orders(ro_no)").order("created_at", { ascending: false }).limit(50)
  ]);

  const vehicleOptions = (vehicles ?? []).map((v) => ({
    id: v.id,
    label: `${v.stock_no} · ${[v.make, v.model, v.year].filter(Boolean).join(" ")} · ${v.vin}`
  }));

  return (
    <div>
      <PageHeader title="Taller" description="Órdenes de reparación, partidas y asignación de mecánicos" />
      <WorkshopClient
        role={session.profile.role}
        orders={(orders ?? []).map((o) => ({
          id: o.id,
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
      />
    </div>
  );
}
