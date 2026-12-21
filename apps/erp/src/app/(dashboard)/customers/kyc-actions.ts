"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, encryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { loadKycContext } from "@/lib/kyc-data";
import { recordKycVersion } from "@/lib/kyc-history-data";
import { type KycVersionEvent } from "@/lib/kyc-history";
import { parseRemovalReason } from "@/lib/retention";
import {
  KYC_MANAGER_ROLES,
  canManageKyc,
  isHabitualCustomer,
  isIdDocType,
  isRiskLevel,
  isValidDateOnly,
  manualFactorKeys,
  nextReviewOn,
  todayInSantoDomingo
} from "@/lib/kyc";

// Ficha «Conozca su Cliente». Las tablas solo se escriben desde el servidor: el nivel de riesgo se calcula aquí a
// partir de la configuración del concesionario y no lo puede fijar el usuario con una llamada directa a la API.

const MAX_RELATED_PERSONS = 20;

function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean ? clean : null;
}

const optionalText = (max: number, label: string) =>
  z.string().max(max, `${label}: máximo ${max} caracteres`).nullable();

const profileSchema = z.object({
  customer_id: z.uuid("Cliente inválido"),
  nationality: optionalText(80, "Nacionalidad"),
  residence_country: z.string().regex(/^[A-Za-z]{2}$/, "El país de residencia se escribe con 2 letras (por ejemplo DO)").nullable(),
  occupation: optionalText(160, "Profesión u ocupación"),
  main_activity: optionalText(200, "Actividad principal"),
  company_type: optionalText(80, "Tipo de persona jurídica"),
  registry_number: optionalText(80, "Registro Mercantil"),
  registry_jurisdiction: optionalText(120, "Jurisdicción de inscripción"),
  purpose: optionalText(500, "Propósito de la relación"),
  origin_of_funds: optionalText(500, "Origen de los fondos"),
  bank_reference: optionalText(300, "Información bancaria"),
  commercial_references: optionalText(500, "Referencias comerciales"),
  verification_notes: optionalText(500, "Evidencia de verificación"),
  sanctions_checked_on: z.string().refine(isValidDateOnly, "Fecha de verificación inválida").nullable(),
  id_doc_type: z.string().refine(isIdDocType, "Tipo de documento inválido").nullable(),
  id_doc_number: z.string().max(40, "El documento es demasiado largo").nullable(),
  pep_position: optionalText(160, "Cargo del PEP")
});

async function roleOf(userId: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("profiles").select("role").eq("id", userId).maybeSingle();
  return data?.role ?? null;
}

/** Recalcula y guarda el puntaje y el nivel de riesgo a partir de lo que hay guardado. */
async function syncRisk(dealerId: string, customerId: string, userId: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const context = await loadKycContext(supabase, dealerId, customerId);
  if (!context?.profile) return;
  const flags = new Set(manualFactorKeys(context.config));
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("customer_kyc_profiles")
    .update({
      risk_score: context.risk.score,
      risk_level: context.risk.level,
      risk_flags: context.profile.risk_flags.filter((flag) => flags.has(flag)),
      updated_by: userId
    })
    .eq("id", context.profile.id)
    .eq("dealer_id", dealerId);
  if (error) throw new Error("No se pudo actualizar el nivel de riesgo.");
}

/** Crea la ficha vacía si todavía no existe (por ejemplo al agregar un beneficiario final primero). */
async function ensureProfile(dealerId: string, customerId: string, userId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("customer_kyc_profiles")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("customer_id", customerId)
    .maybeSingle();
  if (existing) return;
  const { error } = await admin
    .from("customer_kyc_profiles")
    .insert({ dealer_id: dealerId, customer_id: customerId, created_by: userId, updated_by: userId });
  // Otra petición pudo crearla a la vez: la restricción única lo detiene y la ficha ya existe.
  if (error && error.code !== "23505") throw new Error("No se pudo crear la ficha del cliente.");
}

/**
 * Cierra una acción sobre la ficha: guarda la versión con lo que quedó (Norma 02-2018, art. 33), refresca las
 * páginas y devuelve el resultado. Si el historial falla, el cambio ya está guardado y se avisa para que se repita.
 */
async function finishKycAction(
  dealerId: string,
  customerId: string,
  userId: string,
  event: KycVersionEvent,
  success: string
): Promise<{ success: string } | { error: string }> {
  const recorded = await recordKycVersion(dealerId, customerId, event, userId);
  revalidatePath(`/customers/${customerId}`);
  revalidatePath(`/customers/${customerId}/kyc`);
  if (!recorded) return { error: "El cambio se guardó, pero no se pudo registrar en el historial de la ficha. Vuelve a guardar para completarlo." };
  return { success };
}

async function customerExists(dealerId: string, customerId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("customers").select("id").eq("id", customerId).eq("dealer_id", dealerId).maybeSingle();
  return Boolean(data);
}

export const saveKycProfileAction = withPermission("customers.kyc", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = profileSchema.safeParse({
    customer_id: formData.get("customer_id"),
    nationality: text(formData, "nationality"),
    residence_country: text(formData, "residence_country"),
    occupation: text(formData, "occupation"),
    main_activity: text(formData, "main_activity"),
    company_type: text(formData, "company_type"),
    registry_number: text(formData, "registry_number"),
    registry_jurisdiction: text(formData, "registry_jurisdiction"),
    purpose: text(formData, "purpose"),
    origin_of_funds: text(formData, "origin_of_funds"),
    bank_reference: text(formData, "bank_reference"),
    commercial_references: text(formData, "commercial_references"),
    verification_notes: text(formData, "verification_notes"),
    sanctions_checked_on: text(formData, "sanctions_checked_on"),
    id_doc_type: text(formData, "id_doc_type"),
    id_doc_number: text(formData, "id_doc_number"),
    pep_position: text(formData, "pep_position")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const input = parsed.data;
  if (input.sanctions_checked_on && input.sanctions_checked_on > todayInSantoDomingo()) {
    return { error: "La fecha de verificación no puede ser futura" };
  }
  if (input.id_doc_number && !input.id_doc_type) return { error: "Elige el tipo de documento de identidad" };
  if (!(await customerExists(dealerId, input.customer_id))) return { error: "Cliente no encontrado" };

  const role = await roleOf(userId);
  const isPep = formData.get("is_pep") === "on";

  let idDoc: { ciphertext: string; hash: string } | null = null;
  if (input.id_doc_number) {
    try {
      idDoc = encryptPii(input.id_doc_number);
    } catch (e) {
      return { error: `PII_KEY no configurada: ${(e as Error).message}` };
    }
  }

  await ensureProfile(dealerId, input.customer_id, userId);
  const supabase = await createSupabaseServerClient();
  const current = await loadKycContext(supabase, dealerId, input.customer_id);
  if (!current?.profile) return { error: "No se pudo cargar la ficha del cliente" };

  // Solo la alta gerencia cambia los factores de riesgo marcados a mano; quien llena la ficha no puede bajar el riesgo.
  const allowedFlags = new Set(manualFactorKeys(current.config));
  const flags = canManageKyc(role)
    ? formData.getAll("risk_flags").filter((flag): flag is string => typeof flag === "string" && allowedFlags.has(flag))
    : current.profile.risk_flags;

  // Cambiar el estado de PEP invalida la aprobación anterior de la alta gerencia.
  const keepApproval = isPep && current.profile.is_pep && current.profile.pep_approved_at !== null;

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("customer_kyc_profiles")
    .update({
      residence_country: input.residence_country ? input.residence_country.toUpperCase() : null,
      occupation: input.occupation,
      main_activity: input.main_activity,
      company_type: input.company_type,
      registry_number: input.registry_number,
      registry_jurisdiction: input.registry_jurisdiction,
      purpose: input.purpose,
      origin_of_funds: input.origin_of_funds,
      bank_reference: input.bank_reference,
      commercial_references: input.commercial_references,
      verification_notes: input.verification_notes,
      sanctions_checked_on: input.sanctions_checked_on,
      ...(input.id_doc_type ? { id_doc_type: input.id_doc_type } : {}),
      ...(idDoc ? { id_doc_enc: idDoc.ciphertext, id_doc_hash: idDoc.hash } : {}),
      is_pep: isPep,
      pep_position: isPep ? input.pep_position : null,
      ...(keepApproval ? {} : { pep_approved_by: null, pep_approved_at: null }),
      risk_flags: flags,
      updated_by: userId
    })
    .eq("id", current.profile.id)
    .eq("dealer_id", dealerId);
  if (error) return { error: "No se pudo guardar la ficha del cliente" };

  // La nacionalidad vive en el cliente: la usan los contratos y documentos de la venta.
  if (input.nationality !== current.customer.nationality) {
    const { error: customerError } = await supabase
      .from("customers")
      .update({ nationality: input.nationality })
      .eq("id", input.customer_id)
      .eq("dealer_id", dealerId);
    if (customerError) {
      await recordKycVersion(dealerId, input.customer_id, "profile_saved", userId);
      return { error: "Se guardó la ficha, pero no se pudo actualizar la nacionalidad del cliente" };
    }
  }

  await syncRisk(dealerId, input.customer_id, userId);
  await logAudit({ action: "update", entity: "customer_kyc", entityId: current.profile.id, dealerId, meta: { customer_id: input.customer_id } });
  return finishKycAction(dealerId, input.customer_id, userId, "profile_saved", "Ficha guardada");
});

const personSchema = z.object({
  customer_id: z.uuid("Cliente inválido"),
  role: z.enum(["representative", "beneficial_owner"], "Elige si es representante o beneficiario final"),
  full_name: z.string().min(2, "Escribe el nombre completo").max(160, "El nombre es demasiado largo"),
  id_type: z.string().refine(isIdDocType, "Tipo de documento inválido"),
  id_number: z.string().max(40, "El documento es demasiado largo").nullable(),
  nationality: optionalText(80, "Nacionalidad"),
  position: optionalText(120, "Cargo"),
  ownership_pct: z.number().gt(0, "La participación debe ser mayor que 0").max(100, "La participación no puede superar 100").nullable(),
  notes: optionalText(300, "Notas")
});

export const addRelatedPersonAction = withPermission("customers.kyc", async (formData: FormData, dealerId: string, userId: string) => {
  const pctText = text(formData, "ownership_pct");
  const parsed = personSchema.safeParse({
    customer_id: formData.get("customer_id"),
    role: formData.get("role"),
    full_name: text(formData, "full_name") ?? "",
    id_type: text(formData, "id_type") ?? "cedula",
    id_number: text(formData, "id_number"),
    nationality: text(formData, "nationality"),
    position: text(formData, "position"),
    ownership_pct: pctText === null ? null : Number(pctText.replace(",", ".")),
    notes: text(formData, "notes")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  const input = parsed.data;
  if (input.ownership_pct !== null && Number.isNaN(input.ownership_pct)) return { error: "La participación debe ser un número" };
  if (input.role === "representative" && input.ownership_pct !== null) return { error: "La participación solo aplica al beneficiario final" };
  if (!(await customerExists(dealerId, input.customer_id))) return { error: "Cliente no encontrado" };

  let identifier: { ciphertext: string; hash: string } | null = null;
  if (input.id_number) {
    try {
      identifier = encryptPii(input.id_number);
    } catch (e) {
      return { error: `PII_KEY no configurada: ${(e as Error).message}` };
    }
  }

  const admin = createSupabaseAdminClient();
  const { count } = await admin
    .from("customer_related_persons")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealerId)
    .eq("customer_id", input.customer_id)
    .is("removed_at", null);
  if ((count ?? 0) >= MAX_RELATED_PERSONS) return { error: `Un cliente admite hasta ${MAX_RELATED_PERSONS} representantes y beneficiarios finales` };

  await ensureProfile(dealerId, input.customer_id, userId);
  const { data: person, error } = await admin
    .from("customer_related_persons")
    .insert({
      dealer_id: dealerId,
      customer_id: input.customer_id,
      role: input.role,
      full_name: input.full_name,
      id_type: input.id_type,
      id_enc: identifier?.ciphertext ?? null,
      id_hash: identifier?.hash ?? null,
      nationality: input.nationality,
      position: input.position,
      ownership_pct: input.ownership_pct,
      is_pep: formData.get("is_pep") === "on",
      notes: input.notes,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: "No se pudo agregar a la persona" };

  await syncRisk(dealerId, input.customer_id, userId);
  await logAudit({ action: "create", entity: "customer_related_person", entityId: person.id, dealerId, meta: { customer_id: input.customer_id, role: input.role } });
  return finishKycAction(
    dealerId,
    input.customer_id,
    userId,
    "person_added",
    input.role === "representative" ? "Representante agregado" : "Beneficiario final agregado"
  );
});

/**
 * Quita a una persona de la ficha sin borrarla (Norma 02-2018, art. 33): el registro de quién era representante o
 * beneficiario final se conserva 10 años con la fecha, el responsable y el motivo del retiro.
 */
export const removeRelatedPersonAction = withPermission("customers.kyc", async (formData: FormData, dealerId: string, userId: string) => {
  const personId = z.uuid().safeParse(formData.get("person_id"));
  if (!personId.success) return { error: "Persona inválida" };
  const parsedReason = parseRemovalReason(formData.get("reason"));
  if ("error" in parsedReason) return { error: parsedReason.error };
  const admin = createSupabaseAdminClient();
  const { data: person } = await admin
    .from("customer_related_persons")
    .select("id, customer_id, role, removed_at")
    .eq("id", personId.data)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!person) return { error: "Persona no encontrada" };
  if (person.removed_at) return { error: "Esta persona ya estaba retirada de la ficha" };

  const { data: updated, error } = await admin
    .from("customer_related_persons")
    .update({ removed_at: new Date().toISOString(), removed_by: userId, removal_reason: parsedReason.reason })
    .eq("id", person.id)
    .eq("dealer_id", dealerId)
    .is("removed_at", null)
    .select("id")
    .maybeSingle();
  if (error || !updated) return { error: "No se pudo quitar a la persona" };

  await syncRisk(dealerId, person.customer_id, userId);
  await logAudit({
    action: "custom",
    entity: "customer_related_person",
    entityId: person.id,
    dealerId,
    meta: { event: "removed", customer_id: person.customer_id, role: person.role, reason: parsedReason.reason }
  });
  return finishKycAction(dealerId, person.customer_id, userId, "person_removed", "Persona quitada de la ficha; queda guardada con su motivo");
});

/** La relación con una PEP necesita la aprobación de la alta gerencia antes de establecerse o continuar (art. 28). */
export const approvePepAction = withPermission(
  "customers",
  async (formData: FormData, dealerId: string, userId: string) => {
    const customerId = z.uuid().safeParse(formData.get("customer_id"));
    if (!customerId.success) return { error: "Cliente inválido" };
    const supabase = await createSupabaseServerClient();
    const context = await loadKycContext(supabase, dealerId, customerId.data);
    if (!context?.profile) return { error: "Cliente no encontrado" };
    if (!context.pepActive) return { error: "Este cliente no está marcado como persona expuesta políticamente" };

    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("customer_kyc_profiles")
      .update({ pep_approved_by: userId, pep_approved_at: new Date().toISOString(), updated_by: userId })
      .eq("id", context.profile.id)
      .eq("dealer_id", dealerId);
    if (error) return { error: "No se pudo registrar la aprobación" };

    await logAudit({ action: "custom", entity: "customer_kyc", entityId: context.profile.id, dealerId, meta: { customer_id: customerId.data, event: "pep_approved" } });
    return finishKycAction(dealerId, customerId.data, userId, "pep_approved", "Aprobación de la alta gerencia registrada");
  },
  { roles: [...KYC_MANAGER_ROLES] }
);

/** Ajuste manual del nivel de riesgo, con motivo. Dejar el nivel vacío vuelve al cálculo automático. */
export const overrideRiskAction = withPermission(
  "customers",
  async (formData: FormData, dealerId: string, userId: string) => {
    const customerId = z.uuid().safeParse(formData.get("customer_id"));
    if (!customerId.success) return { error: "Cliente inválido" };
    const levelText = text(formData, "level");
    const reason = text(formData, "reason");
    if (levelText !== null && !isRiskLevel(levelText)) return { error: "Nivel de riesgo inválido" };
    if (levelText !== null && (!reason || reason.length < 5)) return { error: "Escribe el motivo del ajuste (mínimo 5 caracteres)" };
    if (reason && reason.length > 500) return { error: "El motivo no puede superar 500 caracteres" };

    const supabase = await createSupabaseServerClient();
    const context = await loadKycContext(supabase, dealerId, customerId.data);
    if (!context?.profile) return { error: "No hay una ficha para este cliente" };

    const admin = createSupabaseAdminClient();
    const { error } = await admin
      .from("customer_kyc_profiles")
      .update({
        risk_override_level: levelText,
        risk_override_reason: levelText === null ? null : reason,
        updated_by: userId
      })
      .eq("id", context.profile.id)
      .eq("dealer_id", dealerId);
    if (error) return { error: "No se pudo guardar el ajuste" };

    await logAudit({
      action: "custom",
      entity: "customer_kyc",
      entityId: context.profile.id,
      dealerId,
      meta: { customer_id: customerId.data, event: "risk_override", level: levelText }
    });
    return finishKycAction(
      dealerId,
      customerId.data,
      userId,
      "risk_override",
      levelText === null ? "Se volvió al cálculo automático del riesgo" : "Nivel de riesgo ajustado"
    );
  },
  { roles: [...KYC_MANAGER_ROLES] }
);

/** Marca la ficha como revisada hoy y fija la próxima revisión (art. 27: cada año si es habitual, cada dos si es ocasional). */
export const markKycReviewedAction = withPermission("customers.kyc", async (formData: FormData, dealerId: string, userId: string) => {
  const customerId = z.uuid().safeParse(formData.get("customer_id"));
  if (!customerId.success) return { error: "Cliente inválido" };
  const supabase = await createSupabaseServerClient();
  const context = await loadKycContext(supabase, dealerId, customerId.data);
  if (!context?.profile) return { error: "Primero llena la ficha del cliente" };
  if (!context.complete) {
    return { error: `Faltan datos para dar la ficha por revisada: ${context.gaps.map((gap) => gap.label).join("; ")}` };
  }
  if (context.pepActive && !context.profile.pep_approved_at) {
    return { error: "La relación con una persona expuesta políticamente necesita la aprobación de la alta gerencia" };
  }

  const today = todayInSantoDomingo();
  const since = new Date(`${today}T00:00:00Z`);
  since.setUTCFullYear(since.getUTCFullYear() - 1);
  const { count, error: countError } = await supabase
    .from("sale_orders")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealerId)
    .eq("customer_id", customerId.data)
    .neq("status", "cancelled")
    .gte("created_at", since.toISOString());
  if (countError) return { error: "No se pudo contar las operaciones del cliente" };

  const habitual = isHabitualCustomer(count ?? 0);
  const next = nextReviewOn(today, habitual, context.config);
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("customer_kyc_profiles")
    .update({ last_reviewed_on: today, next_review_on: next, updated_by: userId })
    .eq("id", context.profile.id)
    .eq("dealer_id", dealerId);
  if (error) return { error: "No se pudo registrar la revisión" };

  await logAudit({
    action: "custom",
    entity: "customer_kyc",
    entityId: context.profile.id,
    dealerId,
    meta: { customer_id: customerId.data, event: "reviewed", habitual, next_review_on: next }
  });
  return finishKycAction(dealerId, customerId.data, userId, "reviewed", `Ficha revisada. Próxima revisión: ${next}`);
});
