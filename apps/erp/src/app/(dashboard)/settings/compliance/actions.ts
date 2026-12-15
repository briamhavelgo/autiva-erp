"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { riskFactorsToStored, todayInSantoDomingo } from "@/lib/kyc";
import { parseComplianceSettings } from "@/lib/kyc-settings";

// Ajustes de cumplimiento PLA/FT del concesionario. Solo el dueño y el administrador los cambian (módulo de configuración).
// Se escribe desde el servidor: la tabla no admite escrituras directas desde el navegador.
export const saveComplianceSettingsAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseComplianceSettings(formData, todayInSantoDomingo());
  if ("error" in parsed) return { error: parsed.error };
  const input = parsed.value;

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("dealer_compliance_settings").upsert(
    {
      dealer_id: dealerId,
      officer_name: input.officerName,
      officer_position: input.officerPosition,
      officer_email: input.officerEmail,
      officer_phone: input.officerPhone,
      officer_uaf_registered_on: input.officerUafRegisteredOn,
      cash_report_threshold_usd: input.cashReportThresholdUsd,
      reference_exchange_rate: input.referenceExchangeRate,
      beneficial_owner_threshold_pct: input.beneficialOwnerThresholdPct,
      review_months_habitual: input.reviewMonthsHabitual,
      review_months_occasional: input.reviewMonthsOccasional,
      risk_medium_from: input.riskMediumFrom,
      risk_high_from: input.riskHighFrom,
      required_fields_individual: input.requiredIndividual,
      required_fields_company: input.requiredCompany,
      risk_factors: riskFactorsToStored(input.riskFactors),
      updated_by: userId
    },
    { onConflict: "dealer_id" }
  );
  if (error) return { error: "No se pudo guardar la configuración de cumplimiento" };

  await logAudit({ action: "update", entity: "dealer_compliance_settings", entityId: dealerId, dealerId });
  revalidatePath("/settings/compliance");
  revalidatePath("/customers");
  return { success: "Configuración de cumplimiento guardada" };
});
