import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { WorkshopClient } from "./workshop-client";

export default async function WorkshopPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: orders }, { data: vehicles }, { data: mechanics }, { data: items }, { data: workshops }, { data: branches }, { data: openExits }] = await Promise.all([
    supabase.from("repair_orders").select("*, vehicles(make, model, year, stock_no, vin)").order("created_at", { ascending: false }).limit(50),
    supabase.from("vehicles").select("id, stock_no, make, model, year, vin").not("status", "in", "(sold,reserved,returned)"),
    supabase.from("profiles").select("id, full_name").eq("role", "mechanic"),
    supabase.from("repair_order_items").select("*, repair_orders(ro_no)").order("created_at", { ascending: false }).limit(50),
    supabase.from("workshops").select("id, name, kind, contact_name, phone, email, address, specialty, notes, branch_id, is_active").order("name"),
    supabase.from("branches").select("id, name").order("name"),
    // Conduces abiertos hacia un taller: dan los vehículos que hay adentro de cada uno.
    supabase.from("vehicle_exits").select("workshop_id").not("workshop_id", "is", null).is("returned_at", null).is("voided_at", null)
  ]);

  const branchNames = new Map((branches ?? []).map((b) => [b.id, b.name]));
  const insideByWorkshop = new Map<string, number>();
  for (const exit of openExits ?? []) {
    if (exit.workshop_id) insideByWorkshop.set(exit.workshop_id, (insideByWorkshop.get(exit.workshop_id) ?? 0) + 1);
  }

  const vehicleOptions = (vehicles ?? []).map((v) => ({
    id: v.id,
    label: `${v.stock_no} · ${[v.make, v.model, v.year].filter(Boolean).join(" ")} · ${v.vin}`
  }));

  return (
    <div>
      <PageHeader title="Taller" description="Órdenes de reparación, partidas, mecánicos y talleres" />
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
        workshops={(workshops ?? []).map((w) => ({
          ...w,
          branch_name: w.branch_id ? branchNames.get(w.branch_id) ?? null : null,
          vehicles_inside: insideByWorkshop.get(w.id) ?? 0
        }))}
        branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name }))}
      />
    </div>
  );
}
