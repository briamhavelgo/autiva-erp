import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { loadComplianceConfig } from "@/lib/kyc-data";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { loadOfficerCandidates } from "@/lib/compliance-officer-data";
import { holidayDates, missingHolidayYears } from "@/lib/holidays";
import { loadHolidayRows } from "@/lib/holidays-data";
import { loadTrainingSettings } from "@/lib/compliance-training-data";
import { todayInSantoDomingo } from "@/lib/kyc";
import { ComplianceForm } from "./compliance-form";
import { HolidaysCard } from "./holidays-card";
import { TrainingSettingsCard } from "./training-settings-card";

export default async function ComplianceSettingsPage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return <p>No se encontró el concesionario activo.</p>;
  const supabase = await createSupabaseServerClient();
  const config = await loadComplianceConfig(supabase, dealerId);
  const admin = createSupabaseAdminClient();
  const [holidayRows, officerCandidates, trainingSettings] = await Promise.all([loadHolidayRows(admin, dealerId), loadOfficerCandidates(admin, dealerId), loadTrainingSettings(admin, dealerId)]);
  const thisYear = Number(todayInSantoDomingo().slice(0, 4));
  const missingYears = missingHolidayYears(holidayDates(holidayRows), [thisYear]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cumplimiento (prevención de lavado de activos)"
        description="Oficial de cumplimiento, matriz de riesgo y datos que exige la ficha «Conozca su Cliente». Base: Ley 155-17 y Norma General DGII 02-2018."
        backHref="/settings"
        backLabel="Volver a configuración"
      />
      <ComplianceForm config={config} officerCandidates={officerCandidates} />
      <TrainingSettingsCard settings={trainingSettings} />
      <HolidaysCard rows={holidayRows} missingYears={missingYears} />
    </div>
  );
}
