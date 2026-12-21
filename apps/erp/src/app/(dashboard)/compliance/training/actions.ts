"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { todayInSantoDomingo } from "@/lib/kyc";
import { parseTrainingInput, parseTrainingRemovalReason, type TrainingFields } from "@/lib/compliance-training";

// Registro de capacitaciones en prevención de lavado (Norma 02-2018, art. 9). Es la constancia que la DGII puede pedir:
// no se borra ni se corrige, solo se quita con un motivo. La tabla solo se escribe desde el servidor.

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

function strings(formData: FormData, name: string): string[] {
  return formData.getAll(name).filter((value): value is string => typeof value === "string");
}

function trainingFields(formData: FormData): TrainingFields {
  return {
    heldOn: field(formData, "held_on"),
    topic: field(formData, "topic"),
    kind: field(formData, "kind"),
    modality: field(formData, "modality"),
    location: field(formData, "location"),
    hours: field(formData, "hours"),
    trainerName: field(formData, "trainer_name"),
    trainerCredential: field(formData, "trainer_credential"),
    topics: strings(formData, "topics"),
    notes: field(formData, "notes"),
    attendeeProfileIds: strings(formData, "attendee_profile_id"),
    attendeeNames: field(formData, "attendee_names")
  };
}

/** Nombre de cada usuario indicado, solo si es del concesionario. Devuelve null si alguno no lo es. */
async function profileNames(admin: AdminClient, dealerId: string, ids: readonly string[]): Promise<Map<string, string> | null> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data, error } = await admin.from("profiles").select("id, full_name").eq("dealer_id", dealerId).in("id", [...ids]);
  if (error) return null;
  for (const row of data ?? []) names.set(row.id, row.full_name);
  return ids.every((id) => names.has(id)) ? names : null;
}

export const registerTrainingAction = withPermission("compliance.training", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseTrainingInput(trainingFields(formData), todayInSantoDomingo());
  if ("error" in parsed) return { error: parsed.error };
  const input = parsed.value;

  const admin = createSupabaseAdminClient();
  const names = await profileNames(admin, dealerId, input.attendeeProfileIds);
  if (!names) return { error: "Uno de los asistentes no es un usuario de este concesionario" };

  const { data: created, error } = await admin
    .from("compliance_trainings")
    .insert({
      dealer_id: dealerId,
      held_on: input.heldOn,
      topic: input.topic,
      kind: input.kind,
      modality: input.modality,
      location: input.location,
      hours: input.hours,
      trainer_name: input.trainerName,
      trainer_credential: input.trainerCredential,
      topics: input.topics,
      notes: input.notes,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: "No se pudo registrar la capacitación" };

  const { error: attendeesError } = await admin.from("compliance_training_attendees").insert([
    ...input.attendeeProfileIds.map((profileId) => ({ dealer_id: dealerId, training_id: created.id, profile_id: profileId, attendee_name: names.get(profileId) ?? "" })),
    ...input.attendeeNames.map((name) => ({ dealer_id: dealerId, training_id: created.id, profile_id: null, attendee_name: name }))
  ]);
  if (attendeesError) {
    // Un registro sin asistentes no sirve de constancia y las capacitaciones no se borran: queda quitado con el motivo.
    await admin
      .from("compliance_trainings")
      .update({ removed_at: new Date().toISOString(), removed_by: userId, removal_reason: "No se pudieron guardar los asistentes; se registró de nuevo" })
      .eq("id", created.id)
      .eq("dealer_id", dealerId);
    return { error: "No se pudieron guardar los asistentes. Intenta registrar la capacitación otra vez" };
  }

  await logAudit({
    action: "create",
    entity: "compliance_training",
    entityId: created.id,
    dealerId,
    meta: { held_on: input.heldOn, kind: input.kind, hours: input.hours, attendees: input.attendeeProfileIds.length + input.attendeeNames.length }
  });
  revalidatePath("/compliance", "layout");
  return { success: "Capacitación registrada" };
});

/** Agrega asistentes que faltaron a una capacitación vigente. No se quita a nadie: para corregirla se quita y se registra de nuevo. */
export const addTrainingAttendeesAction = withPermission("compliance.training", async (formData: FormData, dealerId: string, userId: string) => {
  const trainingId = z.uuid().safeParse(field(formData, "training_id"));
  if (!trainingId.success) return { error: "Capacitación inválida" };
  const profileIds = [...new Set(strings(formData, "attendee_profile_id").map((id) => id.toLowerCase()))];
  const typedNames = [...new Set((field(formData, "attendee_names") ?? "").split(/\r?\n/).map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean))];
  if (profileIds.some((id) => !z.uuid().safeParse(id).success)) return { error: "Uno de los asistentes no es válido" };
  if (typedNames.some((name) => name.length < 2 || name.length > 160)) return { error: "Cada nombre de asistente debe tener entre 2 y 160 caracteres" };
  if (profileIds.length + typedNames.length === 0) return { error: "Indica quién más asistió" };
  if (typedNames.length > 60) return { error: "Se admiten hasta 60 asistentes sin usuario por vez" };

  const admin = createSupabaseAdminClient();
  const { data: training, error: trainingError } = await admin
    .from("compliance_trainings")
    .select("id, removed_at")
    .eq("id", trainingId.data)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (trainingError) return { error: "No se pudo leer la capacitación" };
  if (!training) return { error: "Capacitación no encontrada" };
  if (training.removed_at) return { error: "La capacitación está quitada: no admite más asistentes" };

  const names = await profileNames(admin, dealerId, profileIds);
  if (!names) return { error: "Uno de los asistentes no es un usuario de este concesionario" };
  const { data: existing, error: existingError } = await admin
    .from("compliance_training_attendees")
    .select("profile_id")
    .eq("dealer_id", dealerId)
    .eq("training_id", training.id);
  if (existingError) return { error: "No se pudieron leer los asistentes" };
  const already = new Set((existing ?? []).map((row) => row.profile_id).filter((id): id is string => id !== null));
  const newProfiles = profileIds.filter((id) => !already.has(id));
  if (newProfiles.length + typedNames.length === 0) return { error: "Esas personas ya figuran como asistentes" };

  const { error } = await admin.from("compliance_training_attendees").insert([
    ...newProfiles.map((profileId) => ({ dealer_id: dealerId, training_id: training.id, profile_id: profileId, attendee_name: names.get(profileId) ?? "" })),
    ...typedNames.map((name) => ({ dealer_id: dealerId, training_id: training.id, profile_id: null, attendee_name: name }))
  ]);
  if (error) return { error: "No se pudieron agregar los asistentes" };

  await logAudit({ action: "update", entity: "compliance_training", entityId: training.id, dealerId, meta: { attendees_added: newProfiles.length + typedNames.length, by: userId } });
  revalidatePath("/compliance", "layout");
  return { success: "Asistentes agregados" };
});

export const removeTrainingAction = withPermission("compliance.training", async (formData: FormData, dealerId: string, userId: string) => {
  const trainingId = z.uuid().safeParse(field(formData, "training_id"));
  if (!trainingId.success) return { error: "Capacitación inválida" };
  const reason = parseTrainingRemovalReason(field(formData, "reason"));
  if ("error" in reason) return { error: reason.error };

  const admin = createSupabaseAdminClient();
  const { data: removed, error } = await admin
    .from("compliance_trainings")
    .update({ removed_at: new Date().toISOString(), removed_by: userId, removal_reason: reason.value })
    .eq("id", trainingId.data)
    .eq("dealer_id", dealerId)
    .is("removed_at", null)
    .select("id, held_on, kind, hours")
    .maybeSingle();
  if (error) return { error: "No se pudo quitar la capacitación" };
  if (!removed) return { error: "Capacitación no encontrada o ya quitada" };

  await logAudit({
    action: "update",
    entity: "compliance_training",
    entityId: removed.id,
    dealerId,
    meta: { removed: true, reason: reason.value, held_on: removed.held_on, kind: removed.kind, hours: removed.hours }
  });
  revalidatePath("/compliance", "layout");
  return { success: "Capacitación quitada; queda guardada con su motivo" };
});
