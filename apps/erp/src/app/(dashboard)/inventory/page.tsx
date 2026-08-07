import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { InventoryTable } from "./inventory-table";

export default async function InventoryPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: vehicles } = await supabase
    .from("vehicles")
    .select("id, stock_no, vin, make, model, year, color, mileage, status, list_price, list_currency")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div>
      <PageHeader title="Inventario" description="Vehículos, ficha técnica, costos y conduces" />
      <InventoryTable data={(vehicles ?? []) as never} role={session.profile.role} />
    </div>
  );
}
