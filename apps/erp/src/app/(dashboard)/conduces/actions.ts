"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { claimAttachmentPath, validateClaimAttachment } from "@/lib/claim-attachments";

const CONDUCE_BUCKET = "conduce-signed";

async function removeObject(path: string) {
  try {
    await createSupabaseAdminClient().storage.from(CONDUCE_BUCKET).remove([path]);
  } catch {
    // La limpieza no debe ocultar el resultado de la acción principal.
  }
}

/**
 * Adjunta (o reemplaza) el conduce firmado: PDF o foto, hasta 10 MB. Se valida el tipo, el tamaño
 * y la firma real del archivo. Un conduce anulado no admite evidencia.
 */
export const uploadSignedConduceAction = withPermission("inventory", async (formData: FormData, dealerId: string, userId: string) => {
  const exitId = String(formData.get("exit_id") ?? "");
  if (!z.uuid().safeParse(exitId).success) return { error: "Conduce inválido" };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Elige el archivo del conduce firmado" };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const invalid = validateClaimAttachment({ name: file.name, type: file.type, size: file.size, bytes });
  if (invalid) return { error: invalid };

  const supabase = await createSupabaseServerClient();
  const { data: exit } = await supabase
    .from("vehicle_exits")
    .select("id, vehicle_id, voided_at, signed_file_path")
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!exit) return { error: "Conduce no encontrado" };
  if (exit.voided_at) return { error: "El conduce está anulado y no admite archivos." };

  const path = claimAttachmentPath(dealerId, exitId, randomUUID(), file.name);
  const { error: uploadError } = await supabase.storage.from(CONDUCE_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploadError) return { error: "No se pudo guardar el archivo. Intenta de nuevo." };

  const { data: updated, error } = await supabase
    .from("vehicle_exits")
    .update({ signed_file_path: path, signed_file_name: file.name.slice(0, 255), signed_at: new Date().toISOString(), signed_by: userId })
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .is("voided_at", null)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    await removeObject(path);
    return { error: error?.message ?? "El conduce ya no admite archivos." };
  }

  if (exit.signed_file_path) await removeObject(exit.signed_file_path);
  await logAudit({
    action: "update",
    entity: "vehicle_exit",
    entityId: exitId,
    meta: { signed: true, replaced: Boolean(exit.signed_file_path), vehicle_id: exit.vehicle_id },
    dealerId
  });
  revalidatePath("/conduces");
  revalidatePath(`/conduces/${exitId}`);
  revalidatePath(`/inventory/${exit.vehicle_id}`);
  return { success: exit.signed_file_path ? "Conduce firmado reemplazado" : "Conduce firmado adjuntado" };
});
