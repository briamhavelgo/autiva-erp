"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { riskFactorsToStored, todayInSantoDomingo } from "@/lib/kyc";
import { parseComplianceSettings } from "@/lib/kyc-settings";
import { parseHolidayInput } from "@/lib/holidays";
import { loadOfficerCandidates, loadOfficerProfileId } from "@/lib/compliance-officer-data";
import { parseTrainingSettings } from "@/lib/compliance-training";

// Ajustes de cumplimiento PLA/FT del concesionario. Solo el dueño y el administrador los cambian (módulo de configuración).
// Se escribe desde el servidor: la tabla no admite escrituras directas desde el navegador.
export const saveComplianceSettingsAction = withPermission("settings.compliance", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseComplianceSettings(formData, todayInSantoDomingo());
  if ("error" in parsed) return { error: parsed.error };
  const input = parsed.value;

  const admin = createSupabaseAdminClient();
  // El oficial es una persona activa de este concesionario con un rol que entra a cumplimiento. La base lo vuelve a exigir.
  if (input.officerProfileId) {
    const candidates = await loadOfficerCandidates(admin, dealerId);
    if (!candidates.some((candidate) => candidate.id === input.officerProfileId)) {
      return { error: "Elige como oficial a un usuario activo del concesionario: dueño, administrador, gerente o finanzas" };
    }
  }
  const previousOfficerId = await loadOfficerProfileId(admin, dealerId);
  const { error } = await admin.from("dealer_compliance_settings").upsert(
    {
      dealer_id: dealerId,
      officer_profile_id: input.officerProfileId,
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

  await logAudit({
    action: "update",
    entity: "dealer_compliance_settings",
    entityId: dealerId,
    dealerId,
    // Quién ve los casos de operaciones sospechosas cambia con la designación: queda constancia de quién era y quién es.
    meta: previousOfficerId !== input.officerProfileId ? { officer_profile_id_before: previousOfficerId, officer_profile_id_after: input.officerProfileId } : undefined
  });
  revalidatePath("/settings/compliance");
  revalidatePath("/compliance", "layout");
  revalidatePath("/customers");
  return { success: "Configuración de cumplimiento guardada" };
});

/**
 * Agrega un día no laborable propio (por ejemplo, uno decretado después de publicar el calendario). Los feriados
 * oficiales los carga el sistema y no se editan aquí. Los plazos de los ROS se calculan con estos días.
 */
export const addHolidayAction = withPermission("settings.compliance", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseHolidayInput(formData.get("holiday_on"), formData.get("name"));
  if ("error" in parsed) return { error: parsed.error };

  const admin = createSupabaseAdminClient();
  const { data: official } = await admin.from("business_holidays").select("id").is("dealer_id", null).eq("holiday_on", parsed.date).maybeSingle();
  if (official) return { error: "Esa fecha ya es un feriado oficial" };
  const { data: created, error } = await admin
    .from("business_holidays")
    .insert({ dealer_id: dealerId, holiday_on: parsed.date, name: parsed.name, created_by: userId })
    .select("id")
    .single();
  if (error) return { error: error.code === "23505" ? "Esa fecha ya está en tu calendario" : "No se pudo agregar el día no laborable" };

  await logAudit({ action: "create", entity: "business_holiday", entityId: created.id, dealerId, meta: { holiday_on: parsed.date, name: parsed.name } });
  revalidatePath("/settings/compliance");
  revalidatePath("/compliance", "layout");
  return { success: "Día no laborable agregado" };
});

export const removeHolidayAction = withPermission("settings.compliance", async (formData: FormData, dealerId: string) => {
  const holidayId = String(formData.get("holiday_id") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(holidayId)) return { error: "Día inválido" };

  const admin = createSupabaseAdminClient();
  // Solo se quitan los días propios: un feriado oficial (sin concesionario) nunca coincide con este filtro.
  const { data: removed, error } = await admin
    .from("business_holidays")
    .delete()
    .eq("id", holidayId)
    .eq("dealer_id", dealerId)
    .select("holiday_on, name")
    .maybeSingle();
  if (error) return { error: "No se pudo quitar el día no laborable" };
  if (!removed) return { error: "Día no encontrado" };

  await logAudit({ action: "delete", entity: "business_holiday", entityId: holidayId, dealerId, meta: { holiday_on: removed.holiday_on, name: removed.name } });
  revalidatePath("/settings/compliance");
  revalidatePath("/compliance", "layout");
  return { success: "Día no laborable quitado" };
});

/**
 * Ajustes de la capacitación anual (Norma 02-2018, art. 9): horas mínimas del oficial, capacitaciones generales al año y
 * qué roles cuentan como personal. Solo se tocan esas columnas; el resto de la configuración de cumplimiento sigue igual.
 */
export const saveTrainingSettingsAction = withPermission("settings.compliance", async (formData: FormData, dealerId: string, userId: string) => {
  const text = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  };
  const parsed = parseTrainingSettings({
    officerMinHours: text("training_officer_min_hours"),
    generalMinPerYear: text("training_general_min_per_year"),
    staffRoles: formData.getAll("training_staff_roles").filter((value): value is string => typeof value === "string")
  });
  if ("error" in parsed) return { error: parsed.error };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("dealer_compliance_settings").upsert(
    {
      dealer_id: dealerId,
      training_officer_min_hours: parsed.value.officerMinHours,
      training_general_min_per_year: parsed.value.generalMinPerYear,
      training_staff_roles: parsed.value.staffRoles,
      updated_by: userId
    },
    { onConflict: "dealer_id" }
  );
  if (error) return { error: "No se pudieron guardar los ajustes de capacitación" };

  await logAudit({ action: "update", entity: "dealer_compliance_settings", entityId: dealerId, dealerId, meta: { training_officer_min_hours: parsed.value.officerMinHours, training_general_min_per_year: parsed.value.generalMinPerYear, training_staff_roles: parsed.value.staffRoles } });
  revalidatePath("/settings/compliance");
  revalidatePath("/compliance", "layout");
  return { success: "Ajustes de capacitación guardados" };
});
