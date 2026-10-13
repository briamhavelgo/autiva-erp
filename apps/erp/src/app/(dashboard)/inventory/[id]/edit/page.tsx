import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { requireModuleEdit } from "@/lib/module-access";
import { VehicleForm } from "../../new/vehicle-form";
import { updateVehicleAction } from "../../actions";

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireModuleEdit("inventory");
  const supabase = await createSupabaseServerClient();
  const [{ data: vehicle }, { data: suppliers }, { data: branches }] = await Promise.all([
    supabase.from("vehicles").select("*").eq("id", id).maybeSingle(),
    supabase.from("suppliers").select("id, name").eq("is_dealer", true).order("name"),
    supabase.from("branches").select("id, name, is_main").order("is_main", { ascending: false })
  ]);
  if (!vehicle) notFound();

  return (
    <div className="space-y-6">
      <PageHeader title="Editar vehículo" description="Actualiza la ficha técnica y los datos comerciales" />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
      <VehicleForm vehicle={vehicle} editAction={updateVehicleAction} dealerSuppliers={suppliers ?? []} branches={branches ?? []} />
      </section>
    </div>
  );
}
