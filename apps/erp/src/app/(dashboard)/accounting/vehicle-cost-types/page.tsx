import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { getPermissions } from "@/lib/user-permissions";
import { VehicleCostTypesClient } from "./vehicle-cost-types-client";

export default async function VehicleCostTypesPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();

  const dealerId = session.profile.dealer_id!;
  const canEdit = permissions.has("accounting.catalog");
  const supabase = await createSupabaseServerClient();

  const { data: types } = await supabase
    .from("vehicle_cost_types")
    .select("id, code, name, default_capitalization, is_active, is_system, sort_order")
    .eq("dealer_id", dealerId)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/accounting">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Contabilidad
          </Link>
        </Button>
      </div>
      <PageHeader
        title="Tipos de costo por vehículo"
        description="Catálogo editable de conceptos de costo para vehículos en inventario. Los tipos desactivados dejan de ofrecerse sin alterar costos históricos."
      />
      <VehicleCostTypesClient types={types ?? []} canEdit={canEdit} />
    </div>
  );
}
