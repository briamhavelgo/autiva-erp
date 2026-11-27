import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canEditModule } from "@/lib/permissions";
import { PART_VIN_CHANGE_ROLES, WAREHOUSE_MANAGER_ROLES } from "@/lib/warehouse-parts";
import { WarehouseClient } from "./warehouse-client";

export default async function WarehousePage() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  const supabase = await createSupabaseServerClient();
  const role = session.profile.role;

  const [{ data: warehouses }, { data: parts }, { data: movements }, { data: people }] = await Promise.all([
    supabase.from("warehouses").select("id, name, location, is_active").eq("dealer_id", dealerId).order("name"),
    supabase
      .from("warehouse_parts")
      .select("id, warehouse_id, kind, name, part_number, assigned_vin, assigned_vehicle_id, quantity_on_hand, notes")
      .eq("dealer_id", dealerId)
      .order("name")
      .limit(2000),
    supabase
      .from("warehouse_part_movements")
      .select("id, part_id, warehouse_id, movement_type, quantity, balance_after, original_vin, destination_vin, destination_vehicle_id, vin_differs, reason, notes, performed_by, performed_at")
      .eq("dealer_id", dealerId)
      .order("performed_at", { ascending: false })
      .limit(500),
    supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId)
  ]);

  const warehouseNames = new Map((warehouses ?? []).map((warehouse) => [warehouse.id, warehouse.name]));
  const partNames = new Map((parts ?? []).map((part) => [part.id, part.name]));
  const personNames = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));

  return (
    <div className="space-y-5">
      <PageHeader
        title="Almacén de piezas"
        description="Existencias y movimientos de piezas individuales o agrupadas, con control por chasis."
      />
      <WarehouseClient
        warehouses={warehouses ?? []}
        parts={(parts ?? []).map((part) => ({ ...part, warehouse_name: warehouseNames.get(part.warehouse_id) ?? "Almacén" }))}
        movements={(movements ?? []).map((movement) => ({
          ...movement,
          part_name: partNames.get(movement.part_id) ?? "Pieza",
          warehouse_name: warehouseNames.get(movement.warehouse_id) ?? "Almacén",
          performed_by_name: movement.performed_by ? personNames.get(movement.performed_by) ?? "Usuario" : "Usuario eliminado"
        }))}
        canEdit={canEditModule(role, "warehouse")}
        canManageWarehouses={(WAREHOUSE_MANAGER_ROLES as readonly string[]).includes(role)}
        canChangeVin={(PART_VIN_CHANGE_ROLES as readonly string[]).includes(role)}
      />
    </div>
  );
}
