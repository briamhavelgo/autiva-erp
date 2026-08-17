import { PageHeader } from "@/components/page-header";
import { createSupabaseServerClient } from "@autiva/database";
import { VehicleForm } from "./vehicle-form";

export default async function NewVehiclePage() {
  const supabase = await createSupabaseServerClient();
  const { data: suppliers } = await supabase.from("suppliers").select("id, name").eq("is_dealer", true).order("name");

  return (
    <div className="space-y-6">
      <PageHeader title="Nuevo vehículo" description="Registra la ficha técnica, VIN y costos iniciales" />
      <VehicleForm dealerSuppliers={suppliers ?? []} />
    </div>
  );
}
