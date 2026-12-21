"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { currentDealerId, logAudit } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { safeClaimFileName, validateClaimAttachment, validateClaimAttachmentMetadata } from "@/lib/claim-attachments";
import {
  CUSTOMER_ATTACHMENT_BUCKET,
  canRemoveCustomerAttachments,
  customerAttachmentPath,
  isCustomerAttachmentKind
} from "@/lib/customer-attachments";
import { parseRemovalReason } from "@/lib/retention";
import type { ActionResult } from "@/lib/use-toast-action";

// Adjuntos de un cliente. La carga va directo al almacenamiento con una URL firmada para no pasar el archivo por
// la Server Action; el servidor valida los datos y la firma real del archivo antes de registrarlo.
export interface CustomerAttachmentInput {
  kind: string;
  fileName: string;
  contentType: string;
  size: number;
  description: string;
}
export interface CustomerAttachmentResult extends ActionResult {
  path?: string;
  token?: string;
}

function parseInput(value: unknown): CustomerAttachmentInput | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (
    typeof input.kind !== "string" || typeof input.fileName !== "string" || typeof input.contentType !== "string" ||
    typeof input.size !== "number" || !Number.isSafeInteger(input.size) || typeof input.description !== "string"
  ) return null;
  return { kind: input.kind, fileName: input.fileName, contentType: input.contentType, size: input.size, description: input.description };
}

async function writerContext(): Promise<{ error: string } | { dealerId: string; role: string; userId: string }> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };
  const supabase = await createSupabaseServerClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "Sin sesión" };
  const [{ data: profile }, { data: dealer }] = await Promise.all([
    supabase.from("profiles").select("role, is_active").eq("id", user.user.id).maybeSingle(),
    supabase.from("dealers").select("status, setup_completed_at").eq("id", dealerId).maybeSingle()
  ]);
  if (!dealer) return { error: "No se encontró el concesionario." };
  if (!profile?.is_active || dealer.status === "suspended") {
    return { error: "Tu usuario o el concesionario está inactivo. Contacta al administrador." };
  }
  if (dealer.setup_completed_at === null) {
    return {
      error: profile.role === "owner"
        ? "Completa la configuración inicial del concesionario antes de continuar."
        : "El concesionario está en configuración; el owner debe completarla."
    };
  }
  if (!(await getPermissions()).has("customers.edit")) return { error: "Acceso denegado. No tienes permisos para este módulo." };
  return { dealerId, role: profile.role, userId: user.user.id };
}

async function removeUploadedObject(path: string): Promise<void> {
  try {
    await createSupabaseAdminClient().storage.from(CUSTOMER_ATTACHMENT_BUCKET).remove([path]);
  } catch {
    // La limpieza no debe ocultar el error que impidió adjuntar el archivo.
  }
}

function validateDescription(input: CustomerAttachmentInput): string | null {
  if (!isCustomerAttachmentKind(input.kind)) return "Elige el tipo de documento";
  if (input.description.trim().length > 300) return "La descripción no puede superar 300 caracteres";
  return null;
}

export async function prepareCustomerAttachmentUploadAction(customerId: string, inputValue: unknown): Promise<CustomerAttachmentResult> {
  const context = await writerContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(customerId).success) return { error: "Cliente inválido" };
  const input = parseInput(inputValue);
  if (!input) return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size }) ?? validateDescription(input);
  if (invalid) return { error: invalid };

  const supabase = await createSupabaseServerClient();
  const { data: customer } = await supabase.from("customers").select("id").eq("id", customerId).eq("dealer_id", context.dealerId).maybeSingle();
  if (!customer) return { error: "Cliente no encontrado" };

  const path = customerAttachmentPath(context.dealerId, customerId, crypto.randomUUID(), input.fileName);
  const { data, error } = await supabase.storage.from(CUSTOMER_ATTACHMENT_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return { error: "No se pudo preparar la carga del archivo" };
  return { path: data.path, token: data.token };
}

export async function completeCustomerAttachmentUploadAction(customerId: string, inputValue: unknown): Promise<ActionResult> {
  const context = await writerContext();
  if ("error" in context) return { error: context.error };
  if (!z.uuid().safeParse(customerId).success) return { error: "Cliente inválido" };
  const input = parseInput(inputValue);
  const path = inputValue && typeof inputValue === "object" ? (inputValue as Record<string, unknown>).path : null;
  if (!input || typeof path !== "string") return { error: "Datos del archivo inválidos" };
  const invalid = validateClaimAttachmentMetadata({ name: input.fileName, type: input.contentType, size: input.size }) ?? validateDescription(input);
  if (invalid) return { error: invalid };
  const description = input.description.trim();

  const prefix = `${context.dealerId}/${customerId}/`;
  const objectName = path.startsWith(prefix) ? path.slice(prefix.length) : "";
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}-.+$/i.test(objectName) ||
    !objectName.endsWith(`-${safeClaimFileName(input.fileName)}`)
  ) {
    return { error: "La ruta de carga no corresponde a este cliente" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: already } = await supabase.from("customer_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
  if (already) return { error: "El archivo ya fue adjuntado" };

  const { data: fileData, error: downloadError } = await supabase.storage.from(CUSTOMER_ATTACHMENT_BUCKET).download(path);
  if (downloadError || !fileData) {
    await removeUploadedObject(path);
    return { error: "No se pudo leer el archivo cargado" };
  }
  if (fileData.size !== input.size || fileData.type !== input.contentType) {
    await removeUploadedObject(path);
    return { error: "El archivo cargado no coincide con sus datos" };
  }
  const fileError = validateClaimAttachment({
    name: input.fileName, type: fileData.type, size: fileData.size, bytes: new Uint8Array(await fileData.arrayBuffer())
  });
  if (fileError) {
    await removeUploadedObject(path);
    return { error: fileError };
  }

  // La fila solo la registra el servidor: el rol authenticated no tiene permiso de inserción en la tabla.
  const { data: attachment, error } = await createSupabaseAdminClient()
    .from("customer_attachments")
    .insert({
      dealer_id: context.dealerId,
      customer_id: customerId,
      uploaded_by: context.userId,
      kind: input.kind,
      file_path: path,
      file_name: input.fileName.slice(0, 255),
      content_type: fileData.type,
      size_bytes: fileData.size,
      description: description || null
    })
    .select("id")
    .single();
  if (error) {
    const { data: attached } = await supabase.from("customer_attachments").select("id").eq("dealer_id", context.dealerId).eq("file_path", path).maybeSingle();
    if (!attached) await removeUploadedObject(path);
    return { error: error.message };
  }

  await logAudit({
    action: "create",
    entity: "customer_attachment",
    entityId: attachment.id,
    dealerId: context.dealerId,
    meta: { customer_id: customerId, kind: input.kind, file_name: input.fileName }
  });
  revalidatePath(`/customers/${customerId}`);
  // La ficha «Conozca su Cliente» cuenta estos documentos para saber si está completa.
  revalidatePath(`/customers/${customerId}/kyc`);
  return { success: "Documento adjuntado" };
}

/**
 * Retira un documento del cliente sin borrarlo (Norma 02-2018, art. 33: el expediente se conserva 10 años). La fila
 * y el archivo quedan guardados con la fecha, el responsable y el motivo; la base de datos impide el borrado físico.
 */
export async function removeCustomerAttachmentAction(attachmentId: string, reasonInput: string): Promise<ActionResult> {
  const context = await writerContext();
  if ("error" in context) return { error: context.error };
  if (!canRemoveCustomerAttachments(context.role)) return { error: "Solo el dueño, el administrador o un gerente retiran documentos." };
  if (!z.uuid().safeParse(attachmentId).success) return { error: "Documento inválido" };
  const parsedReason = parseRemovalReason(reasonInput);
  if ("error" in parsedReason) return { error: parsedReason.error };

  const supabase = await createSupabaseServerClient();
  const { data: attachment } = await supabase
    .from("customer_attachments")
    .select("id, customer_id, kind, file_name, removed_at")
    .eq("id", attachmentId)
    .eq("dealer_id", context.dealerId)
    .maybeSingle();
  if (!attachment) return { error: "Documento no encontrado" };
  if (attachment.removed_at) return { error: "Este documento ya estaba retirado" };

  const { data: updated, error } = await createSupabaseAdminClient()
    .from("customer_attachments")
    .update({ removed_at: new Date().toISOString(), removed_by: context.userId, removal_reason: parsedReason.reason })
    .eq("id", attachmentId)
    .eq("dealer_id", context.dealerId)
    .is("removed_at", null)
    .select("id")
    .maybeSingle();
  if (error || !updated) return { error: "No se pudo retirar el documento" };

  await logAudit({
    action: "custom",
    entity: "customer_attachment",
    entityId: attachment.id,
    dealerId: context.dealerId,
    meta: { event: "removed", customer_id: attachment.customer_id, kind: attachment.kind, file_name: attachment.file_name, reason: parsedReason.reason }
  });
  revalidatePath(`/customers/${attachment.customer_id}`);
  revalidatePath(`/customers/${attachment.customer_id}/kyc`);
  return { success: "Documento retirado; queda guardado con su motivo" };
}
