"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { canAccessCRM } from "@/lib/permissions";
import { isLeadAssignee } from "@/lib/lead-validation";
import { evidenceStoragePath, validateEvidenceFile } from "@/lib/evidence-files";
import {
  agreementFormSchema,
  agreementIdSchema,
  agreementUpdateSchema,
  cancelSchema,
  fulfilSchema,
  reopenSchema,
  saleOrderIdSchema,
  stepTitleSchema
} from "@/lib/sale-agreements";

export interface AgreementActionResult {
  error?: string;
  success?: string;
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function currentCrmContext(): Promise<{ error: string } | { dealerId: string }> {
  const session = await getSession();
  if (!session?.profile || !session.profile.is_active) return { error: "Sin permisos para el CRM" };
  if (session.dealer?.setup_completed_at === null) {
    return { error: "El concesionario está en configuración; el owner debe completarla." };
  }
  if (session.dealer?.status === "suspended" || !canAccessCRM(session.profile.role, session.dealer?.plan)) {
    return { error: "Sin permisos para el CRM" };
  }
  if (!session.profile.dealer_id) return { error: "Sin concesionario" };
  return { dealerId: session.profile.dealer_id };
}

type Supabase = Awaited<ReturnType<typeof createSupabaseServerClient>>;

async function assigneeError(supabase: Supabase, dealerId: string, assigneeId: string): Promise<string | null> {
  const { data, error } = await supabase.from("profiles").select("dealer_id, role, is_active").eq("id", assigneeId).maybeSingle();
  if (error) return error.message;
  return data && isLeadAssignee(data, dealerId)
    ? null
    : "El responsable debe ser un usuario activo del equipo comercial de este concesionario.";
}

export async function createSaleAgreementAction(_prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };

  const orderId = saleOrderIdSchema.safeParse(text(formData, "sale_order_id"));
  if (!orderId.success) return { error: "Selecciona la venta del acuerdo" };
  const parsed = agreementFormSchema.safeParse({
    agreement_type: text(formData, "agreement_type"),
    description: text(formData, "description"),
    conditions: text(formData, "conditions"),
    assigned_to: text(formData, "assigned_to"),
    committed_date: text(formData, "committed_date"),
    idempotency_key: text(formData, "idempotency_key")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const assignee = await assigneeError(supabase, context.dealerId, parsed.data.assigned_to);
  if (assignee) return { error: assignee };

  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("id, status")
    .eq("id", orderId.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "La venta no existe en este concesionario" };
  if (order.status === "cancelled") return { error: "No se pueden registrar acuerdos sobre una venta cancelada" };

  const { data, error } = await supabase
    .from("sale_agreements")
    .insert({
      dealer_id: context.dealerId,
      sale_order_id: order.id,
      agreement_type: parsed.data.agreement_type,
      description: parsed.data.description,
      conditions: parsed.data.conditions || null,
      assigned_to: parsed.data.assigned_to,
      committed_date: parsed.data.committed_date,
      idempotency_key: parsed.data.idempotency_key
    })
    .select("id")
    .single();

  if (error) {
    // Reintento del mismo formulario: el acuerdo ya quedó registrado una vez.
    if (error.code === "23505") return { success: "El acuerdo ya estaba registrado" };
    return { error: error.message };
  }

  await logAudit({ action: "create", entity: "sale_agreement", entityId: data.id, dealerId: context.dealerId, meta: { sale_order_id: order.id, agreement_type: parsed.data.agreement_type } });
  revalidatePath("/agreements");
  return { success: "Acuerdo registrado" };
}

export async function updateSaleAgreementAction(agreementId: string, _prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };

  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };
  const parsed = agreementUpdateSchema.safeParse({
    agreement_type: text(formData, "agreement_type"),
    description: text(formData, "description"),
    conditions: text(formData, "conditions"),
    assigned_to: text(formData, "assigned_to"),
    committed_date: text(formData, "committed_date"),
    reschedule_reason: text(formData, "reschedule_reason")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: existingError } = await supabase
    .from("sale_agreements")
    .select("id, status, agreement_type, description, conditions, assigned_to, committed_date, sale_order_id")
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (existingError) return { error: existingError.message };
  if (!existing) return { error: "Acuerdo no encontrado" };
  if (existing.status !== "pending") return { error: "Un acuerdo cumplido o cancelado no se puede editar" };

  if (parsed.data.assigned_to !== existing.assigned_to) {
    const assignee = await assigneeError(supabase, context.dealerId, parsed.data.assigned_to);
    if (assignee) return { error: assignee };
  }

  const changes = {
    agreement_type: parsed.data.agreement_type,
    description: parsed.data.description,
    conditions: parsed.data.conditions || null,
    assigned_to: parsed.data.assigned_to,
    committed_date: parsed.data.committed_date
  };
  const changedFields = (Object.keys(changes) as (keyof typeof changes)[]).filter((key) => changes[key] !== existing[key]);
  if (changedFields.length === 0) return { success: "Sin cambios" };

  // Cambiar la fecha comprometida es reprogramar: exige motivo y la base conserva la fecha anterior.
  const rescheduled = changedFields.includes("committed_date");
  const rescheduleReason = parsed.data.reschedule_reason?.trim() ?? "";
  if (rescheduled && !rescheduleReason) return { error: "Indica el motivo de la reprogramación" };

  const { data, error } = await supabase
    .from("sale_agreements")
    .update(rescheduled ? { ...changes, reschedule_reason: rescheduleReason } : changes)
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "No se pudo actualizar el acuerdo" };

  await logAudit({
    action: "update",
    entity: "sale_agreement",
    entityId: data.id,
    dealerId: context.dealerId,
    meta: {
      sale_order_id: existing.sale_order_id,
      changed: changedFields,
      reschedule_reason: rescheduled ? rescheduleReason : undefined,
      before: Object.fromEntries(changedFields.map((key) => [key, existing[key]])),
      after: Object.fromEntries(changedFields.map((key) => [key, changes[key]]))
    }
  });
  revalidatePath("/agreements");
  return { success: "Acuerdo actualizado" };
}

const stepIdSchema = agreementIdSchema;

export async function addAgreementStepAction(agreementId: string, _prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };
  const title = stepTitleSchema.safeParse(text(formData, "title"));
  if (!title.success) return { error: title.error.issues[0]?.message ?? "Paso inválido" };
  const assignedRaw = text(formData, "assigned_to");
  const assignedTo = assignedRaw && assignedRaw !== "__none" ? assignedRaw : null;

  const supabase = await createSupabaseServerClient();
  if (assignedTo) {
    const assignee = await assigneeError(supabase, context.dealerId, assignedTo);
    if (assignee) return { error: assignee };
  }
  const { data, error } = await supabase
    .from("sale_agreement_steps")
    .insert({ dealer_id: context.dealerId, agreement_id: id.data, title: title.data, assigned_to: assignedTo })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "sale_agreement_step", entityId: data.id, dealerId: context.dealerId, meta: { agreement_id: id.data } });
  revalidatePath("/agreements");
  return { success: "Paso agregado" };
}

export async function setAgreementStepDoneAction(stepId: string, done: boolean): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = stepIdSchema.safeParse(stepId);
  if (!id.success) return { error: "Paso inválido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sale_agreement_steps")
    .update({ status: done ? "done" : "pending" })
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .select("id, agreement_id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Paso no encontrado" };

  await logAudit({ action: "status_change", entity: "sale_agreement_step", entityId: data.id, dealerId: context.dealerId, meta: { agreement_id: data.agreement_id, done } });
  revalidatePath("/agreements");
  return { success: done ? "Paso completado" : "Paso reabierto" };
}

export async function changeAgreementStatusAction(
  agreementId: string,
  kind: "fulfill" | "cancel" | "reopen",
  _prev: AgreementActionResult,
  formData: FormData
): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };

  let changes: { status: "fulfilled" | "cancelled" | "pending"; fulfilled_on?: string; status_reason: string | null };
  if (kind === "fulfill") {
    const parsed = fulfilSchema.safeParse({ fulfilled_on: text(formData, "fulfilled_on"), reason: text(formData, "reason") });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    changes = { status: "fulfilled", fulfilled_on: parsed.data.fulfilled_on, status_reason: parsed.data.reason || null };
  } else if (kind === "cancel") {
    const parsed = cancelSchema.safeParse({ reason: text(formData, "reason") });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    changes = { status: "cancelled", status_reason: parsed.data.reason };
  } else {
    const parsed = reopenSchema.safeParse({ reason: text(formData, "reason") });
    if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    changes = { status: "pending", status_reason: parsed.data.reason };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sale_agreements")
    .update(changes)
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Acuerdo no encontrado" };

  await logAudit({ action: "status_change", entity: "sale_agreement", entityId: data.id, dealerId: context.dealerId, meta: { to: changes.status, reason: changes.status_reason } });
  revalidatePath("/agreements");
  return { success: kind === "fulfill" ? "Acuerdo marcado como cumplido" : kind === "cancel" ? "Acuerdo cancelado" : "Acuerdo reabierto" };
}

export async function uploadAgreementEvidenceAction(agreementId: string, _prev: AgreementActionResult, formData: FormData): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Selecciona un archivo" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const invalid = validateEvidenceFile({ name: file.name, type: file.type, size: file.size, bytes });
  if (invalid) return { error: invalid };

  const description = text(formData, "description").trim();
  if (description.length > 300) return { error: "La descripción no puede superar 300 caracteres" };
  const stepRaw = text(formData, "step_id");
  const stepId = stepRaw && stepRaw !== "__none" ? stepIdSchema.safeParse(stepRaw) : null;
  if (stepId && !stepId.success) return { error: "Paso inválido" };

  const supabase = await createSupabaseServerClient();
  const { data: agreement, error: agreementError } = await supabase
    .from("sale_agreements")
    .select("id, status")
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (agreementError) return { error: agreementError.message };
  if (!agreement) return { error: "Acuerdo no encontrado" };
  if (agreement.status === "cancelled") return { error: "No se adjunta evidencia a un acuerdo cancelado" };

  const path = evidenceStoragePath(context.dealerId, id.data, crypto.randomUUID(), file.name);
  const { error: uploadError } = await supabase.storage.from("agreement-evidence").upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploadError) return { error: "No se pudo guardar el archivo" };

  const { data, error } = await supabase
    .from("sale_agreement_evidence")
    .insert({
      dealer_id: context.dealerId,
      agreement_id: id.data,
      step_id: stepId?.success ? stepId.data : null,
      file_path: path,
      file_name: file.name.slice(0, 255),
      content_type: file.type,
      size_bytes: file.size,
      description: description || null
    })
    .select("id")
    .single();
  if (error) {
    // Si el registro falla, el archivo no se deja huérfano en el almacenamiento.
    await supabase.storage.from("agreement-evidence").remove([path]);
    return { error: error.message };
  }

  await logAudit({ action: "create", entity: "sale_agreement_evidence", entityId: data.id, dealerId: context.dealerId, meta: { agreement_id: id.data, file_name: file.name } });
  revalidatePath("/agreements");
  return { success: "Evidencia adjuntada" };
}
