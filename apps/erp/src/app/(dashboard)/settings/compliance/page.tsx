import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { loadComplianceConfig } from "@/lib/kyc-data";
import { ComplianceForm } from "./compliance-form";

export default async function ComplianceSettingsPage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return <p>No se encontró el concesionario activo.</p>;
  const supabase = await createSupabaseServerClient();
  const config = await loadComplianceConfig(supabase, dealerId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cumplimiento (prevención de lavado de activos)"
        description="Oficial de cumplimiento, matriz de riesgo y datos que exige la ficha «Conozca su Cliente». Base: Ley 155-17 y Norma General DGII 02-2018."
        backHref="/settings"
        backLabel="Volver a configuración"
      />
      <ComplianceForm config={config} />
    </div>
  );
}
