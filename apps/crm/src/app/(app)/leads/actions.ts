"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient, type LeadStage } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { canAccessCRM } from "@/lib/permissions";
import {
  buildLeadStageUpdate,
  canManageLeadPipeline,
  leadStageCategorySchema,
  leadStageKeySchema,
  leadStageLabelSchema,
  leadStagePositionSchema,
  uniqueLeadStageKey
} from "@/lib/lead-pipeline";
import {
  canTransitionFollowupStatus,
  followupNoteSchema,
  followupTypeSchema,
  localDateTimeToIso
} from "@/lib/lead-followups";
import {
  findDuplicateLeadContacts,
  isLeadAssignee,
  leadFormSchema,
  leadNoteSchema,
  normalizeLeadContact
} from "@/lib/lead-validation";
import { buildVehicleSnapshot, quoteFormSchema, santoDomingoDate } from "@/lib/lead-vehicle-quotes";

export interface ActionResult {
  error?: string;
  success?: string;
  warning?: string;
  duplicates?: { id: string; name: string }[];
}

const leadIdSchema = z.string().uuid("Prospecto inválido");
const followupFormSchema = z.object({
  followup_type: followupTypeSchema,
  assigned_to: z.union([z.string().uuid(), z.literal("__unassigned")]),
  scheduled_at: z.string().min(1, "Fecha y hora requeridas"),
  note: followupNoteSchema
});

function toNull(v: string | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

function readFormText(formData: FormData, name: string): string | undefined {
  const value = formData.get(name);
  return typeof value === "string" ? value : undefined;
}

function parseLeadForm(formData: FormData) {
  return leadFormSchema.safeParse({
    name: readFormText(formData, "name"),
    phone: readFormText(formData, "phone"),
    email: readFormText(formData, "email"),
    source: readFormText(formData, "source"),
    interest_make: readFormText(formData, "interest_make"),
    interest_model: readFormText(formData, "interest_model"),
    budget: readFormText(formData, "budget"),
    budget_currency: readFormText(formData, "budget_currency"),
    amount: readFormText(formData, "amount"),
    amount_currency: readFormText(formData, "amount_currency"),
    assigned_to: readFormText(formData, "assigned_to") === "__unassigned"
      ? ""
      : readFormText(formData, "assigned_to")
  });
}

function leadPayload(data: z.infer<typeof leadFormSchema>) {
  return {
    name: data.name,
    phone: toNull(data.phone),
    email: toNull(data.email),
    source: data.source,
    interest_make: toNull(data.interest_make),
    interest_model: toNull(data.interest_model),
    budget: data.budget ?? null,
    budget_currency: data.budget_currency,
    amount: data.amount ?? null,
    amount_currency: data.amount_currency,
    assigned_to: data.assigned_to || null
  };
}

async function currentCrmContext(): Promise<{ error: string } | { dealerId: string; role: string }> {
  const session = await getSession();
  if (!session?.profile || !session.profile.is_active) {
    return { error: "Sin permisos para el CRM" };
  }
  if (session.dealer?.setup_completed_at === null) {
    return { error: "El concesionario está en configuración; el owner debe completarla." };
  }
  if (session.dealer?.status === "suspended" || !canAccessCRM(session.profile.role, session.dealer?.plan)) {
    return { error: "Sin permisos para el CRM" };
  }
  if (!session.profile.dealer_id) return { error: "Sin concesionario" };
  return { dealerId: session.profile.dealer_id, role: session.profile.role };
}

async function currentLeadPipelineManagerContext(): Promise<{ error: string } | { dealerId: string }> {
  const context = await currentCrmContext();
  if ("error" in context) return context;
  if (!canManageLeadPipeline(context.role)) return { error: "Solo owner, admin o gerente puede configurar el pipeline." };
  return { dealerId: context.dealerId };
}

type SupabaseServerClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function validateLeadAssignee(
  supabase: SupabaseServerClient,
  dealerId: string,
  assigneeId: string | null,
  previousAssigneeId?: string | null
): Promise<string | null> {
  if (!assigneeId || assigneeId === previousAssigneeId) return null;

  const { data, error } = await supabase
    .from("profiles")
    .select("dealer_id, role, is_active")
    .eq("id", assigneeId)
    .maybeSingle();

  if (error) return error.message;
  return data && isLeadAssignee(data, dealerId)
    ? null
    : "El responsable debe ser un usuario activo del equipo comercial de este concesionario.";
}

async function findLeadDuplicates(
  supabase: SupabaseServerClient,
  dealerId: string,
  data: z.infer<typeof leadFormSchema>,
  excludeId?: string
): Promise<{ error: string } | { matches: { id: string; name: string }[] }> {
  const contact = normalizeLeadContact(data.phone, data.email);
  const lookup = async (column: "phone_normalized" | "email_normalized", value: string) => {
    let query = supabase
      .from("leads")
      .select("id, name, phone_normalized, email_normalized")
      .eq("dealer_id", dealerId)
      .eq(column, value)
      .is("archived_at", null);
    if (excludeId) query = query.neq("id", excludeId);
    return query;
  };

  const results = await Promise.all([
    ...(contact.phone ? [lookup("phone_normalized", contact.phone)] : []),
    ...(contact.email ? [lookup("email_normalized", contact.email)] : [])
  ]);
  const failed = results.find((result) => result.error);
  if (failed?.error) return { error: failed.error.message };

  const candidates = results.flatMap((result) => result.data ?? []);
  return {
    matches: findDuplicateLeadContacts(candidates, contact, excludeId)
      .map(({ id, name }) => ({ id, name }))
  };
}

export async function createLeadAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const dealerId = context.dealerId;

  const parsed = parseLeadForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const assigneeId = parsed.data.assigned_to || null;
  const assigneeError = await validateLeadAssignee(supabase, dealerId, assigneeId);
  if (assigneeError) return { error: assigneeError };

  const duplicateResult = await findLeadDuplicates(supabase, dealerId, parsed.data);
  if ("error" in duplicateResult) return { error: duplicateResult.error };
  if (duplicateResult.matches.length && formData.get("confirm_duplicates") !== "on") {
    return {
      warning: "Ya existen prospectos con ese teléfono o correo. Revísalos antes de continuar.",
      duplicates: duplicateResult.matches.slice(0, 5)
    };
  }

  const { data, error } = await supabase
    .from("leads")
    .insert({
      dealer_id: dealerId,
      ...leadPayload(parsed.data)
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "lead", entityId: data.id, dealerId });
  revalidatePath("/leads");
  redirect(`/leads/${data.id}`);
}

export async function updateLeadAction(leadId: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(leadId);
  if (!parsedId.success) return { error: "Prospecto inválido" };
  const parsed = parseLeadForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase
    .from("leads")
    .select("id, assigned_to")
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .is("archived_at", null)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "No se encontró el prospecto activo." };

  const assigneeId = parsed.data.assigned_to || null;
  const assigneeError = await validateLeadAssignee(supabase, context.dealerId, assigneeId, existing.assigned_to);
  if (assigneeError) return { error: assigneeError };

  const duplicateResult = await findLeadDuplicates(supabase, context.dealerId, parsed.data, parsedId.data);
  if ("error" in duplicateResult) return { error: duplicateResult.error };
  if (duplicateResult.matches.length && formData.get("confirm_duplicates") !== "on") {
    return {
      warning: "Ya existen prospectos con ese teléfono o correo. Revísalos antes de continuar.",
      duplicates: duplicateResult.matches.slice(0, 5)
    };
  }

  const { error } = await supabase
    .from("leads")
    .update(leadPayload(parsed.data))
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .is("archived_at", null);
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "lead", entityId: parsedId.data, dealerId: context.dealerId });
  revalidatePath("/leads");
  revalidatePath(`/leads/${parsedId.data}`);
  return { success: "Prospecto actualizado" };
}

export async function moveLeadStageAction(leadId: string, stage: LeadStage, lossReason = ""): Promise<{ error?: string }> {
  const parsedLeadId = leadIdSchema.safeParse(leadId);
  const parsedStage = leadStageKeySchema.safeParse(stage);
  if (!parsedLeadId.success || !parsedStage.success) return { error: "Etapa o prospecto inválido" };
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const dealerId = context.dealerId;

  const supabase = await createSupabaseServerClient();
  const [leadResult, stagesResult] = await Promise.all([
    supabase.from("leads").select("id, stage, won_at, lost_reason").eq("id", parsedLeadId.data).eq("dealer_id", dealerId).is("archived_at", null).maybeSingle(),
    supabase.from("dealer_lead_stages").select("stage_key, category").eq("dealer_id", dealerId)
  ]);
  if (leadResult.error) return { error: leadResult.error.message };
  if (stagesResult.error) return { error: stagesResult.error.message };
  if (!leadResult.data) return { error: "No se encontró el prospecto activo." };
  const lead = leadResult.data;
  const targetStage = stagesResult.data.find(({ stage_key }) => stage_key === parsedStage.data);
  const currentStage = stagesResult.data.find(({ stage_key }) => stage_key === lead.stage);
  if (!targetStage || !currentStage) return { error: "La etapa seleccionada ya no está disponible." };

  const transition = buildLeadStageUpdate({
    stageKey: targetStage.stage_key,
    category: targetStage.category,
    currentCategory: currentStage.category,
    wonAt: lead.won_at,
    lostReason: lead.lost_reason,
    lossReason,
    now: new Date().toISOString()
  });
  if ("error" in transition) return transition;

  const { data: movedLead, error } = await supabase
    .from("leads")
    .update(transition.patch)
    .eq("id", parsedLeadId.data)
    .eq("dealer_id", dealerId)
    .is("archived_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!movedLead) return { error: "No se encontró el prospecto activo." };
  revalidatePath("/leads");
  revalidatePath(`/leads/${parsedLeadId.data}`);
  return {};
}

export async function createLeadStageAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentLeadPipelineManagerContext();
  if ("error" in context) return context;

  const label = leadStageLabelSchema.safeParse(readFormText(formData, "label"));
  const category = leadStageCategorySchema.safeParse(readFormText(formData, "category"));
  if (!label.success) return { error: label.error.issues[0]?.message };
  if (!category.success) return { error: "Categoría inválida" };

  const supabase = await createSupabaseServerClient();
  const { data: stages, error: stagesError } = await supabase
    .from("dealer_lead_stages")
    .select("stage_key, sort_order")
    .eq("dealer_id", context.dealerId);
  if (stagesError) return { error: stagesError.message };

  const stageKey = uniqueLeadStageKey(label.data, (stages ?? []).map(({ stage_key }) => stage_key));
  const sortOrder = Math.min(10000, Math.max(0, ...(stages ?? []).map(({ sort_order }) => sort_order)) + 10);
  const { error } = await supabase.from("dealer_lead_stages").insert({
    dealer_id: context.dealerId,
    stage_key: stageKey,
    label: label.data,
    category: category.data,
    sort_order: sortOrder
  });
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "lead_stage", dealerId: context.dealerId, meta: { stage_key: stageKey, label: label.data, category: category.data } });
  revalidatePath("/settings/pipeline");
  revalidatePath("/leads");
  return { success: `Se agregó la etapa ${label.data}.` };
}

export async function updateLeadStageAction(stageKey: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentLeadPipelineManagerContext();
  if ("error" in context) return context;
  const parsedKey = leadStageKeySchema.safeParse(stageKey);
  const label = leadStageLabelSchema.safeParse(readFormText(formData, "label"));
  const sortOrder = leadStagePositionSchema.safeParse(readFormText(formData, "sort_order"));
  if (!parsedKey.success) return { error: "Etapa inválida" };
  if (!label.success) return { error: label.error.issues[0]?.message };
  if (!sortOrder.success) return { error: sortOrder.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("dealer_lead_stages")
    .update({ label: label.data, sort_order: sortOrder.data })
    .eq("dealer_id", context.dealerId)
    .eq("stage_key", parsedKey.data)
    .select("stage_key")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "No se encontró la etapa." };

  await logAudit({ action: "update", entity: "lead_stage", dealerId: context.dealerId, meta: { stage_key: parsedKey.data, label: label.data, sort_order: sortOrder.data } });
  revalidatePath("/settings/pipeline");
  revalidatePath("/leads");
  return { success: "Etapa actualizada." };
}

export async function deleteLeadStageAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentLeadPipelineManagerContext();
  if ("error" in context) return context;
  const parsedKey = leadStageKeySchema.safeParse(readFormText(formData, "stage_key"));
  if (!parsedKey.success) return { error: "Etapa inválida" };

  const supabase = await createSupabaseServerClient();
  const { data: stage, error: stageError } = await supabase.from("dealer_lead_stages")
    .select("is_default, label")
    .eq("dealer_id", context.dealerId)
    .eq("stage_key", parsedKey.data)
    .maybeSingle();
  if (stageError) return { error: stageError.message };
  if (!stage) return { error: "No se encontró la etapa." };
  if (stage.is_default) return { error: "Las etapas predeterminadas no se pueden eliminar." };

  const { data: lead, error: leadError } = await supabase.from("leads")
    .select("id")
    .eq("dealer_id", context.dealerId)
    .eq("stage", parsedKey.data)
    .limit(1)
    .maybeSingle();
  if (leadError) return { error: leadError.message };
  if (lead) return { error: "Mueve primero los prospectos de esta etapa; no se puede eliminar una etapa ocupada." };

  const { error } = await supabase.from("dealer_lead_stages")
    .delete()
    .eq("dealer_id", context.dealerId)
    .eq("stage_key", parsedKey.data);
  if (error) return { error: error.code === "23503" ? "No se puede eliminar una etapa que tiene prospectos." : error.message };

  await logAudit({ action: "delete", entity: "lead_stage", dealerId: context.dealerId, meta: { stage_key: parsedKey.data, label: stage.label } });
  revalidatePath("/settings/pipeline");
  revalidatePath("/leads");
  return { success: `Se eliminó la etapa ${stage.label}.` };
}

export async function addLeadNoteAction(leadId: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(leadId);
  if (!parsedId.success) return { error: "Prospecto inválido" };
  const parsedNote = leadNoteSchema.safeParse(readFormText(formData, "note"));
  if (!parsedNote.success) return { error: parsedNote.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("lead_activities").insert({
    dealer_id: context.dealerId,
    lead_id: parsedId.data,
    activity_type: "note",
    note: parsedNote.data
  });
  if (error) return { error: error.message };

  revalidatePath(`/leads/${parsedId.data}`);
  return { success: "Nota agregada" };
}

async function setLeadArchived(leadId: string, archived: boolean): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(leadId);
  if (!parsedId.success) return { error: "Prospecto inválido" };

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("leads")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId);
  query = archived ? query.is("archived_at", null) : query.not("archived_at", "is", null);
  const { data, error } = await query.select("id").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: archived ? "El prospecto ya está archivado o no existe." : "El prospecto no está archivado o no existe." };

  await logAudit({
    action: "status_change",
    entity: "lead",
    entityId: parsedId.data,
    dealerId: context.dealerId,
    meta: { archived }
  });
  revalidatePath("/leads");
  revalidatePath(`/leads/${parsedId.data}`);
  return { success: archived ? "Prospecto archivado" : "Prospecto restaurado" };
}

export async function archiveLeadAction(leadId: string): Promise<ActionResult> {
  return setLeadArchived(leadId, true);
}

export async function restoreLeadAction(leadId: string): Promise<ActionResult> {
  return setLeadArchived(leadId, false);
}

function parseFollowupForm(formData: FormData) {
  const parsed = followupFormSchema.safeParse({
    followup_type: readFormText(formData, "followup_type"),
    assigned_to: readFormText(formData, "assigned_to"),
    scheduled_at: readFormText(formData, "scheduled_at"),
    note: readFormText(formData, "note") ?? ""
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de seguimiento inválidos" } as const;
  const scheduledAt = localDateTimeToIso(parsed.data.scheduled_at);
  if (!scheduledAt) return { error: "Fecha y hora inválidas" } as const;
  return {
    data: {
      followup_type: parsed.data.followup_type,
      assigned_to: parsed.data.assigned_to === "__unassigned" ? null : parsed.data.assigned_to,
      scheduled_at: scheduledAt,
      note: toNull(parsed.data.note)
    }
  } as const;
}

async function validateFollowupLead(supabase: SupabaseServerClient, dealerId: string, leadId: string) {
  const { data, error } = await supabase.from("leads")
    .select("id")
    .eq("id", leadId)
    .eq("dealer_id", dealerId)
    .is("archived_at", null)
    .maybeSingle();
  if (error) return error.message;
  return data ? null : "No se encontró el prospecto activo.";
}

export async function createLeadFollowupAction(leadId: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedLeadId = leadIdSchema.safeParse(leadId);
  if (!parsedLeadId.success) return { error: "Prospecto inválido" };
  const parsed = parseFollowupForm(formData);
  if ("error" in parsed) return parsed;
  if (!parsed.data.assigned_to) return { error: "Selecciona un responsable activo del equipo comercial." };

  const supabase = await createSupabaseServerClient();
  const leadError = await validateFollowupLead(supabase, context.dealerId, parsedLeadId.data);
  if (leadError) return { error: leadError };
  const assigneeError = await validateLeadAssignee(supabase, context.dealerId, parsed.data.assigned_to);
  if (assigneeError) return { error: assigneeError };

  const { data, error } = await supabase.from("lead_followups").insert({
    dealer_id: context.dealerId,
    lead_id: parsedLeadId.data,
    ...parsed.data
  }).select("id").single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "lead_followup", entityId: data.id, dealerId: context.dealerId, meta: { lead_id: parsedLeadId.data } });
  revalidatePath("/agenda");
  revalidatePath(`/leads/${parsedLeadId.data}`);
  return { success: "Seguimiento agregado a la agenda." };
}

export async function updateLeadFollowupAction(followupId: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(followupId);
  if (!parsedId.success) return { error: "Seguimiento inválido" };
  const parsed = parseFollowupForm(formData);
  if ("error" in parsed) return parsed;

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("lead_followups")
    .select("id, lead_id, assigned_to")
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "El seguimiento ya no está pendiente o no existe." };
  const leadError = await validateFollowupLead(supabase, context.dealerId, existing.lead_id);
  if (leadError) return { error: leadError };
  const assigneeError = await validateLeadAssignee(supabase, context.dealerId, parsed.data.assigned_to, existing.assigned_to);
  if (assigneeError) return { error: assigneeError };

  const { data, error } = await supabase.from("lead_followups")
    .update(parsed.data)
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "El seguimiento ya no está pendiente o no existe." };

  await logAudit({ action: "update", entity: "lead_followup", entityId: data.id, dealerId: context.dealerId, meta: { lead_id: existing.lead_id } });
  revalidatePath("/agenda");
  revalidatePath(`/leads/${existing.lead_id}`);
  return { success: "Seguimiento reprogramado." };
}

export async function updateLeadFollowupStatusAction(followupId: string, status: "completed" | "cancelled"): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(followupId);
  if (!parsedId.success || !canTransitionFollowupStatus("pending", status)) return { error: "Estado de seguimiento inválido" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("lead_followups")
    .select("lead_id")
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "El seguimiento ya no está pendiente o no existe." };
  const leadError = await validateFollowupLead(supabase, context.dealerId, existing.lead_id);
  if (leadError) return { error: leadError };

  const { data, error } = await supabase.from("lead_followups")
    .update({ status })
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .select("id, lead_id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "El seguimiento ya no está pendiente o no existe." };

  await logAudit({ action: "status_change", entity: "lead_followup", entityId: data.id, dealerId: context.dealerId, meta: { lead_id: data.lead_id, status } });
  revalidatePath("/agenda");
  revalidatePath(`/leads/${data.lead_id}`);
  return { success: status === "completed" ? "Seguimiento completado." : "Seguimiento cancelado." };
}

export interface QuoteActionResult extends ActionResult {
  quoteId?: string;
}

export async function createLeadVehicleQuoteAction(leadId: string, _prev: QuoteActionResult, formData: FormData): Promise<QuoteActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedLeadId = leadIdSchema.safeParse(leadId);
  if (!parsedLeadId.success) return { error: "Prospecto inválido" };
  const parsed = quoteFormSchema(santoDomingoDate()).safeParse({
    vehicle_id: readFormText(formData, "vehicle_id"),
    conditions: readFormText(formData, "conditions") ?? "",
    valid_until: readFormText(formData, "valid_until"),
    payment_form: readFormText(formData, "payment_form"),
    payment_details: readFormText(formData, "payment_details") ?? "",
    charges: readFormText(formData, "charges") ?? ""
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de cotización inválidos" };

  const supabase = await createSupabaseServerClient();
  const [leadResult, vehicleResult] = await Promise.all([
    supabase.from("leads").select("id").eq("id", parsedLeadId.data).eq("dealer_id", context.dealerId).is("archived_at", null).maybeSingle(),
    supabase.from("crm_available_vehicles").select("*").eq("id", parsed.data.vehicle_id).maybeSingle()
  ]);
  if (leadResult.error) return { error: leadResult.error.message };
  if (!leadResult.data) return { error: "No se encontró el prospecto activo." };
  if (vehicleResult.error) return { error: vehicleResult.error.message };
  const vehicle = vehicleResult.data;
  if (!vehicle || vehicle.dealer_id !== context.dealerId || !vehicle.list_price || vehicle.list_price <= 0) {
    return { error: "El vehículo ya no está disponible o no tiene un precio de venta válido." };
  }

  const { data, error } = await supabase.from("lead_vehicle_quotes").insert({
    dealer_id: context.dealerId,
    lead_id: parsedLeadId.data,
    vehicle_id: vehicle.id,
    vehicle_snapshot: buildVehicleSnapshot(vehicle),
    price: vehicle.list_price,
    currency: vehicle.list_currency,
    conditions: toNull(parsed.data.conditions),
    valid_until: parsed.data.valid_until,
    charges: parsed.data.charges,
    payment_form: parsed.data.payment_form,
    payment_details: toNull(parsed.data.payment_details)
  }).select("id").single();
  if (error) {
    return { error: error.code === "23514" ? "El vehículo o el precio cambió. Actualiza la página y vuelve a intentarlo." : "No se pudo crear la cotización." };
  }

  await logAudit({ action: "create", entity: "lead_vehicle_quote", entityId: data.id, dealerId: context.dealerId, meta: { lead_id: parsedLeadId.data, vehicle_id: vehicle.id } });
  revalidatePath(`/leads/${parsedLeadId.data}`);
  revalidatePath("/inventory");
  return { success: "Cotización creada como borrador.", quoteId: data.id };
}

export async function updateLeadVehicleQuoteStatusAction(quoteId: string, status: string): Promise<ActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const parsedId = leadIdSchema.safeParse(quoteId);
  const parsedStatus = z.enum(["sent", "accepted", "rejected"]).safeParse(status);
  if (!parsedId.success || !parsedStatus.success) return { error: "Cotización inválida" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("lead_vehicle_quotes")
    .select("lead_id, status")
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "No se encontró la cotización." };
  const leadError = await validateFollowupLead(supabase, context.dealerId, existing.lead_id);
  if (leadError) return { error: "No se puede actualizar una cotización de un prospecto archivado." };

  const allowed = (existing.status === "draft" && parsedStatus.data === "sent")
    || (existing.status === "sent" && ["accepted", "rejected"].includes(parsedStatus.data));
  if (!allowed) return { error: "La cotización ya no admite ese cambio de estado." };

  const { data, error } = await supabase.from("lead_vehicle_quotes")
    .update({ status: parsedStatus.data })
    .eq("id", parsedId.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", existing.status)
    .select("id")
    .maybeSingle();
  if (error) {
    return { error: error.code === "23514" ? "La cotización venció o el vehículo ya no está disponible." : "No se pudo actualizar la cotización." };
  }
  if (!data) return { error: "La cotización ya fue actualizada." };

  await logAudit({ action: "status_change", entity: "lead_vehicle_quote", entityId: data.id, dealerId: context.dealerId, meta: { lead_id: existing.lead_id, status: parsedStatus.data } });
  revalidatePath(`/leads/${existing.lead_id}`);
  return { success: `Cotización ${parsedStatus.data === "sent" ? "marcada como enviada" : parsedStatus.data === "accepted" ? "aceptada" : "rechazada"}.` };
}
