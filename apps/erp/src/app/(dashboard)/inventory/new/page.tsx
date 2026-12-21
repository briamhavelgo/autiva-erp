import { PageHeader } from "@/components/page-header";
import { createSupabaseServerClient } from "@autiva/database";
import { requirePermissionKey } from "@/lib/module-access";
import { VehicleForm } from "./vehicle-form";

export default async function NewVehiclePage() {
  await requirePermissionKey("inventory.create");
  const supabase = await createSupabaseServerClient();
  const { data: suppliers } = await supabase.from("suppliers").select("id, name").eq("is_dealer", true).order("name");
  const { data: branches } = await supabase.from("branches").select("id, name, is_main").order("is_main", { ascending: false });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nuevo vehículo"
        description="Registra la ficha técnica, VIN y costos iniciales"
        backHref="/inventory"
        backLabel="Volver a inventario"
      />
      <VehicleForm dealerSuppliers={suppliers ?? []} branches={branches ?? []} />
    </div>
  );
}
