import { PageHeader } from "@/components/page-header";
import { VehicleForm } from "./vehicle-form";

export default function NewVehiclePage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Nuevo vehículo" description="Registra la ficha técnica, VIN y costos iniciales" />
      <section className="w-full rounded-lg border bg-card p-6 shadow-sm">
        <VehicleForm />
      </section>
    </div>
  );
}
