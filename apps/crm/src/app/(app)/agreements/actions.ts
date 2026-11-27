"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { getSession, logAudit } from "@autiva/auth";
import { canAccessCRM } from "@/lib/permissions";
import { isLeadAssignee } from "@/lib/lead-validation";
import { santoDomingoDate } from "@/lib/lead-vehicle-quotes";
import { evidenceStoragePath, safeEvidenceFileName, validateEvidenceFile, validateEvidenceFileMetadata } from "@/lib/evidence-files";
import {
  agreementFormSchema,
  agreementIdSchema,
  agreementUpdateSchema,
  canCancelAgreement,
  cancelSchema,
  findSimilarAgreement,
  fulfilSchema,
  isPastCommittedDateChange,
  normalizeCommittedTime,
  normalizeNewlines,
  reopenSchema,
  saleOrderIdSchema,
  stepTitleSchema
} from "@/lib/sale-agreements";

export interface AgreementActionResult {
  error?: string;
  success?: string;
  /** El acuerdo se parece a uno existente: no se guardó y el formulario pide confirmar. */
  warning?: string;
}

export interface EvidenceUploadInput {
  fileName: string;
  contentType: string;
  size: number;
  description: string;
  stepId: string;
}

export interface EvidenceUploadUrlResult extends AgreementActionResult {
  path?: string;
  token?: string;
}

function parseEvidenceUploadInput(value: unknown): EvidenceUploadInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.fileName !== "string" ||
    typeof input.contentType !== "string" ||
    typeof input.size !== "number" ||
    !Number.isSafeInteger(input.size) ||
    typeof input.description !== "string" ||
    typeof input.stepId !== "string"
  ) return null;
  return {
    fileName: input.fileName,
    contentType: input.contentType,
    size: input.size,
    description: normalizeNewlines(input.description),
    stepId: input.stepId
  };
}

function text(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

async function currentCrmContext(): Promise<{ error: string } | { dealerId: string; role: string }> {
  const session = await getSession();
  if (!session?.profile || !session.profile.is_active) return { error: "Sin permisos para el CRM" };
  if (session.dealer?.setup_completed_at === null) {
    return { error: "El concesionario está en configuración; el owner debe completarla." };
  }
  if (session.dealer?.status === "suspended" || !canAccessCRM(session.profile.role, session.dealer?.plan)) {
    return { error: "Sin permisos para el CRM" };
  }
  if (!session.profile.dealer_id) return { error: "Sin concesionario" };
  return { dealerId: session.profile.dealer_id, role: session.profile.role };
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
    committed_time: text(formData, "committed_time"),
    benefit_amount: text(formData, "benefit_amount"),
    benefit_quantity: text(formData, "benefit_quantity"),
    benefit_km_limit: text(formData, "benefit_km_limit"),
    valid_until: text(formData, "valid_until"),
    idempotency_key: text(formData, "idempotency_key")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (isPastCommittedDateChange(parsed.data.committed_date, null, santoDomingoDate())) {
    return { error: "La fecha comprometida no puede ser pasada" };
  }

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

  // Un acuerdo repetido se avisa, no se bloquea: quien registra confirma que de verdad es otro.
  if (text(formData, "confirm_duplicate") !== "1") {
    const { data: existing, error: existingError } = await supabase
      .from("sale_agreements")
      .select("id, agreement_type, description, status, committed_date")
      .eq("dealer_id", context.dealerId)
      .eq("sale_order_id", order.id);
    if (existingError) return { error: existingError.message };
    const similar = findSimilarAgreement(parsed.data, existing ?? []);
    if (similar) {
      return {
        warning: `Ya hay un acuerdo parecido en esta venta ("${similar.description.slice(0, 80)}", ${similar.status === "fulfilled" ? "cumplido" : "pendiente"}). Si de verdad es otro, confírmalo para registrarlo.`
      };
    }
  }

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
      committed_time: parsed.data.committed_time,
      benefit_amount: parsed.data.benefit_amount,
      benefit_quantity: parsed.data.benefit_quantity,
      benefit_km_limit: parsed.data.benefit_km_limit,
      valid_until: parsed.data.valid_until,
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
    committed_time: text(formData, "committed_time"),
    benefit_amount: text(formData, "benefit_amount"),
    benefit_quantity: text(formData, "benefit_quantity"),
    benefit_km_limit: text(formData, "benefit_km_limit"),
    valid_until: text(formData, "valid_until"),
    reschedule_reason: text(formData, "reschedule_reason")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: stored, error: existingError } = await supabase
    .from("sale_agreements")
    .select("id, status, agreement_type, description, conditions, assigned_to, committed_date, committed_time, sale_order_id, benefit_amount, benefit_quantity, benefit_km_limit, valid_until")
    .eq("id", id.data)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (existingError) return { error: existingError.message };
  if (!stored) return { error: "Acuerdo no encontrado" };
  // La base devuelve la hora como HH:MM:SS; el formulario la envía como HH:MM.
  const existing = { ...stored, committed_time: normalizeCommittedTime(stored.committed_time) };
  if (existing.status !== "pending") return { error: "Un acuerdo cumplido o cancelado no se puede editar" };
  if (isPastCommittedDateChange(parsed.data.committed_date, existing.committed_date, santoDomingoDate())) {
    return { error: "La fecha comprometida no puede ser pasada" };
  }

  if (parsed.data.assigned_to !== existing.assigned_to) {
    const assignee = await assigneeError(supabase, context.dealerId, parsed.data.assigned_to);
    if (assignee) return { error: assignee };
  }

  const changes = {
    agreement_type: parsed.data.agreement_type,
    description: parsed.data.description,
    conditions: parsed.data.conditions || null,
    assigned_to: parsed.data.assigned_to,
    committed_date: parsed.data.committed_date,
    committed_time: parsed.data.committed_time,
    benefit_amount: parsed.data.benefit_amount,
    benefit_quantity: parsed.data.benefit_quantity,
    benefit_km_limit: parsed.data.benefit_km_limit,
    valid_until: parsed.data.valid_until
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

async function evidenceTargetError(
  supabase: Supabase,
  dealerId: string,
  agreementId: string,
  stepId: string | null
): Promise<string | null> {
  const { data: agreement, error } = await supabase
    .from("sale_agreements")
    .select("id, status")
    .eq("id", agreementId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error) return error.message;
  if (!agreement) return "Acuerdo no encontrado";
  if (agreement.status === "cancelled") return "No se adjunta evidencia a un acuerdo cancelado";

  if (stepId) {
    const { data: step, error: stepError } = await supabase
      .from("sale_agreement_steps")
      .select("id")
      .eq("id", stepId)
      .eq("agreement_id", agreementId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (stepError) return stepError.message;
    if (!step) return "El paso no pertenece a este acuerdo";
  }
  return null;
}

async function removeUploadedEvidence(path: string): Promise<void> {
  try {
    await createSupabaseAdminClient().storage.from("agreement-evidence").remove([path]);
  } catch {
    // La limpieza no debe ocultar el error que impidió adjuntar la evidencia.
  }
}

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

  if (kind === "cancel" && !canCancelAgreement(context.role)) return { error: "Solo el gerente o el administrador puede cancelar un acuerdo" };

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

export async function prepareAgreementEvidenceUploadAction(
  agreementId: string,
  inputValue: unknown
): Promise<EvidenceUploadUrlResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };
  const input = parseEvidenceUploadInput(inputValue);
  if (!input) return { error: "Datos del archivo inválidos" };

  const invalid = validateEvidenceFileMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  const description = input.description.trim();
  if (description.length > 300) return { error: "La descripción no puede superar 300 caracteres" };
  const stepId = input.stepId ? stepIdSchema.safeParse(input.stepId) : null;
  if (stepId && !stepId.success) return { error: "Paso inválido" };

  const supabase = await createSupabaseServerClient();
  const targetError = await evidenceTargetError(supabase, context.dealerId, id.data, stepId?.success ? stepId.data : null);
  if (targetError) return { error: targetError };

  const path = evidenceStoragePath(context.dealerId, id.data, crypto.randomUUID(), input.fileName);
  const { data, error } = await supabase.storage.from("agreement-evidence").createSignedUploadUrl(path);
  if (error || !data) return { error: "No se pudo preparar la carga del archivo" };
  return { path: data.path, token: data.token };
}

export async function completeAgreementEvidenceUploadAction(
  agreementId: string,
  inputValue: unknown
): Promise<AgreementActionResult> {
  const context = await currentCrmContext();
  if ("error" in context) return { error: context.error };
  const id = agreementIdSchema.safeParse(agreementId);
  if (!id.success) return { error: "Acuerdo inválido" };
  const input = parseEvidenceUploadInput(inputValue);
  const path = inputValue && typeof inputValue === "object" ? (inputValue as Record<string, unknown>).path : null;
  if (!input || typeof path !== "string") return { error: "Datos del archivo inválidos" };

  const invalid = validateEvidenceFileMetadata({ name: input.fileName, type: input.contentType, size: input.size });
  if (invalid) return { error: invalid };
  const description = input.description.trim();
  if (description.length > 300) return { error: "La descripción no puede superar 300 caracteres" };
  const stepId = input.stepId ? stepIdSchema.safeParse(input.stepId) : null;
  if (stepId && !stepId.success) return { error: "Paso inválido" };

  const pathPrefix = `${context.dealerId}/${id.data}/`;
  const objectName = path.startsWith(pathPrefix) ? path.slice(pathPrefix.length) : "";
  const safeName = safeEvidenceFileName(input.fileName);
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-.+$/i.test(objectName) ||
    !objectName.endsWith(`-${safeName}`)
  ) {
    return { error: "La ruta de carga no corresponde a este acuerdo" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existingEvidence, error: existingError } = await supabase
    .from("sale_agreement_evidence")
    .select("id")
    .eq("dealer_id", context.dealerId)
    .eq("file_path", path)
    .maybeSingle();
  if (existingError) return { error: existingError.message };
  if (existingEvidence) return { error: "La evidencia ya fue adjuntada" };

  const targetError = await evidenceTargetError(supabase, context.dealerId, id.data, stepId?.success ? stepId.data : null);
  if (targetError) {
    await removeUploadedEvidence(path);
    return { error: targetError };
  }

  const { data: fileData, error: downloadError } = await supabase.storage.from("agreement-evidence").download(path);
  if (downloadError || !fileData) {
    await removeUploadedEvidence(path);
    return { error: "No se pudo leer el archivo cargado" };
  }
  if (fileData.size !== input.size || fileData.type !== input.contentType) {
    await removeUploadedEvidence(path);
    return { error: "El archivo cargado no coincide con sus datos" };
  }
  const bytes = new Uint8Array(await fileData.arrayBuffer());
  const fileError = validateEvidenceFile({ name: input.fileName, type: fileData.type, size: fileData.size, bytes });
  if (fileError) {
    await removeUploadedEvidence(path);
    return { error: fileError };
  }

  const { data: evidence, error: insertError } = await supabase
    .from("sale_agreement_evidence")
    .insert({
      dealer_id: context.dealerId,
      agreement_id: id.data,
      step_id: stepId?.success ? stepId.data : null,
      file_path: path,
      file_name: input.fileName.slice(0, 255),
      content_type: fileData.type,
      size_bytes: fileData.size,
      description: description || null
    })
    .select("id")
    .single();
  if (insertError) {
    // Si el registro falla, el archivo no se deja huérfano en el almacenamiento.
    const { data: attached } = await supabase
      .from("sale_agreement_evidence")
      .select("id")
      .eq("dealer_id", context.dealerId)
      .eq("file_path", path)
      .maybeSingle();
    if (!attached) await removeUploadedEvidence(path);
    return { error: insertError.message };
  }

  await logAudit({ action: "create", entity: "sale_agreement_evidence", entityId: evidence.id, dealerId: context.dealerId, meta: { agreement_id: id.data, file_name: input.fileName } });
  revalidatePath("/agreements");
  return { success: "Evidencia adjuntada" };
}
