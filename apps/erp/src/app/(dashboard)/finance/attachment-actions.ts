"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { withPermission } from "@/lib/server-action";
import {
  ALLOWED_FINANCE_ATTACHMENT_TYPES,
  buildTransactionAttachmentPath,
  FINANCE_ATTACHMENTS_BUCKET,
  isValidTransactionAttachmentPath,
  MAX_FINANCE_ATTACHMENT_BYTES,
  validateTransactionAttachment,
} from "@/lib/transaction-attachments";

const prepareSchema = z.object({
  transactionId: z.string().uuid("Movimiento inválido"),
  fileName: z.string().trim().min(1, "Nombre de archivo requerido").max(255),
  contentType: z.enum(ALLOWED_FINANCE_ATTACHMENT_TYPES, "Solo se permiten archivos PDF, JPG, PNG o WEBP."),
  sizeBytes: z.coerce
    .number()
    .int()
    .min(1, "El archivo está vacío")
    .max(MAX_FINANCE_ATTACHMENT_BYTES, "El archivo supera el límite de 10 MB"),
});

const completeSchema = z.object({
  transactionId: z.string().uuid("Movimiento inválido"),
  path: z.string().trim().min(1),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.enum(ALLOWED_FINANCE_ATTACHMENT_TYPES),
  sizeBytes: z.coerce.number().int().min(1).max(MAX_FINANCE_ATTACHMENT_BYTES),
  description: z.string().trim().max(300).optional(),
});

const removeSchema = z.object({
  attachmentId: z.string().uuid("Adjunto inválido"),
  transactionId: z.string().uuid("Movimiento inválido"),
});

export const prepareTransactionAttachmentUploadAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = prepareSchema.safeParse({
      transactionId: formData.get("transactionId"),
      fileName: formData.get("fileName"),
      contentType: formData.get("contentType"),
      sizeBytes: formData.get("sizeBytes"),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos de archivo inválidos" };
    }

    const supabase = await createSupabaseServerClient();
    const { data: tx } = await supabase
      .from("transactions")
      .select("id")
      .eq("id", parsed.data.transactionId)
      .eq("dealer_id", dealerId)
      .maybeSingle();

    if (!tx) return { error: "Movimiento o documento no encontrado." };

    const path = buildTransactionAttachmentPath(
      dealerId,
      parsed.data.transactionId,
      randomUUID(),
      parsed.data.fileName
    );

    const { data: signed, error: signError } = await supabase.storage
      .from(FINANCE_ATTACHMENTS_BUCKET)
      .createSignedUploadUrl(path);

    if (signError || !signed) {
      return { error: signError?.message ?? "No se pudo preparar la carga del soporte." };
    }

    return {
      success: "Carga preparada",
      path: signed.path,
      token: signed.token,
    };
  }
);

export const completeTransactionAttachmentUploadAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = completeSchema.safeParse({
      transactionId: formData.get("transactionId"),
      path: formData.get("path"),
      fileName: formData.get("fileName"),
      contentType: formData.get("contentType"),
      sizeBytes: formData.get("sizeBytes"),
      description: formData.get("description") || undefined,
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }

    const { transactionId, path, fileName, contentType, sizeBytes, description } = parsed.data;
    if (!isValidTransactionAttachmentPath(path, dealerId, transactionId)) {
      return { error: "Ruta de archivo inválida." };
    }

    const admin = createSupabaseAdminClient();
    const cleanupOrphan = async () => {
      await admin.storage.from(FINANCE_ATTACHMENTS_BUCKET).remove([path]);
    };

    const { data: blob, error: downloadError } = await admin.storage
      .from(FINANCE_ATTACHMENTS_BUCKET)
      .download(path);

    if (downloadError || !blob) {
      await cleanupOrphan();
      return { error: "No se pudo verificar el archivo subido." };
    }

    const bytes = new Uint8Array(await blob.arrayBuffer());
    const validationError = validateTransactionAttachment({
      name: fileName,
      type: contentType,
      size: bytes.byteLength,
      bytes,
    });
    if (validationError || bytes.byteLength !== sizeBytes) {
      await cleanupOrphan();
      return { error: validationError ?? "El tamaño del archivo no coincide." };
    }

    const supabase = await createSupabaseServerClient();
    const { data: inserted, error: insertError } = await supabase
      .from("transaction_attachments")
      .insert({
        dealer_id: dealerId,
        transaction_id: transactionId,
        file_path: path,
        file_name: fileName,
        content_type: contentType,
        size_bytes: sizeBytes,
        description: description || null,
      })
      .select("id")
      .single();

    if (insertError) {
      await cleanupOrphan();
      return { error: insertError.message };
    }

    await logAudit({
      action: "create",
      entity: "transaction_attachment",
      entityId: inserted.id,
      dealerId,
      meta: { transaction_id: transactionId, file_name: fileName },
    });

    revalidatePath(`/finance/movements/${transactionId}`);
    return { success: "Soporte adjuntado." };
  }
);

export const removeTransactionAttachmentAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string) => {
    const parsed = removeSchema.safeParse({
      attachmentId: formData.get("attachmentId"),
      transactionId: formData.get("transactionId"),
    });
    if (!parsed.success) {
      return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
    }

    const supabase = await createSupabaseServerClient();
    const { data: existing, error: fetchError } = await supabase
      .from("transaction_attachments")
      .select("id, file_path, file_name")
      .eq("id", parsed.data.attachmentId)
      .eq("transaction_id", parsed.data.transactionId)
      .eq("dealer_id", dealerId)
      .maybeSingle();

    if (fetchError) return { error: fetchError.message };
    if (!existing) return { error: "Adjunto no encontrado." };

    const { error: deleteError } = await supabase
      .from("transaction_attachments")
      .delete()
      .eq("id", existing.id)
      .eq("dealer_id", dealerId);

    if (deleteError) return { error: deleteError.message };

    await createSupabaseAdminClient()
      .storage.from(FINANCE_ATTACHMENTS_BUCKET)
      .remove([existing.file_path]);

    await logAudit({
      action: "delete",
      entity: "transaction_attachment",
      entityId: existing.id,
      dealerId,
      meta: { transaction_id: parsed.data.transactionId, file_name: existing.file_name },
    });

    revalidatePath(`/finance/movements/${parsed.data.transactionId}`);
    return { success: "Soporte eliminado." };
  }
);
