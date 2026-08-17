import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { VehicleForm } from "../../new/vehicle-form";
import { updateVehicleAction } from "../../actions";

export default async function EditVehiclePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();
  const [{ data: vehicle }, { data: suppliers }] = await Promise.all([
    supabase.from("vehicles").select("*").eq("id", id).maybeSingle(),
    supabase.from("suppliers").select("id, name").eq("is_dealer", true).order("name")
  ]);
  if (!vehicle) notFound();

  return (
    <div className="space-y-6">
      <PageHeader title="Editar vehículo" description="Actualiza la ficha técnica y los datos comerciales" />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
      <VehicleForm vehicle={vehicle} editAction={updateVehicleAction} dealerSuppliers={suppliers ?? []} />
      </section>
    </div>
  );
}
