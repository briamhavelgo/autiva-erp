"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";

function isIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const createDocumentTemplateAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const documentType = String(formData.get("document_type") ?? "").trim();
  if (!code) return { error: "Código requerido" };
  if (!name) return { error: "Nombre requerido" };
  if (!documentType) return { error: "Tipo de documento requerido" };

  const { data, error } = await createSupabaseAdminClient()
    .from("document_templates")
    .insert({ dealer_id: dealerId, code, name, document_type: documentType, created_by: userId })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "document_template", entityId: data.id, meta: { code }, dealerId });
  revalidatePath("/settings/documents");
  return { success: "Plantilla creada" };
});

export const uploadDocumentTemplateVersionAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const templateId = String(formData.get("template_id") ?? "");
  const file = formData.get("file") as File | null;
  const changeNote = String(formData.get("change_note") ?? "").trim() || null;
  if (!templateId) return { error: "Plantilla no encontrada" };
  if (!file || file.size === 0) return { error: "Debe seleccionar un archivo" };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validationError = validateDocumentFile({ name: file.name, type: file.type, size: file.size, bytes: bytes.slice(0, 12) });
  if (validationError) return { error: validationError };

  const supabase = await createSupabaseServerClient();
  const { data: template } = await supabase
    .from("document_templates")
    .select("id")
    .eq("id", templateId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!template) return { error: "Plantilla no encontrada" };

  const admin = createSupabaseAdminClient();
  const { data: latest } = await admin
    .from("document_template_versions")
    .select("version_no")
    .eq("dealer_id", dealerId)
    .eq("template_id", templateId)
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();
  const versionNo = (latest?.version_no ?? 0) + 1;
  const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${dealerId}/templates/${templateId}/v${versionNo}-${cleanFileName}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: `Error al subir archivo: ${uploadError.message}` };

  const { data, error } = await admin
    .from("document_template_versions")
    .insert({
      dealer_id: dealerId,
      template_id: templateId,
      version_no: versionNo,
      file_path: storagePath,
      file_name: file.name,
      mime: file.type,
      size: file.size,
      sha256,
      variables: {},
      change_note: changeNote,
      created_by: userId
    })
    .select("id")
    .single();

  if (error || !data) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo registrar la versión" };
  }

  await logAudit({ action: "create", entity: "document_template_version", entityId: data.id, meta: { template_id: templateId, version_no: versionNo, sha256 }, dealerId });
  revalidatePath("/settings/documents");
  return { success: `Versión v${versionNo} cargada en borrador` };
});

export const approveDocumentTemplateVersionAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const versionId = String(formData.get("version_id") ?? "");
  const effectiveFrom = String(formData.get("effective_from") ?? "");
  if (!versionId) return { error: "Versión no encontrada" };
  if (!isIsoDate(effectiveFrom)) return { error: "Fecha de vigencia inválida" };

  const { error } = await createSupabaseAdminClient().rpc("approve_document_template_version", {
    p_version_id: versionId,
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_effective_from: effectiveFrom
  });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "document_template_version", entityId: versionId, meta: { to: "approved", effective_from: effectiveFrom }, dealerId });
  revalidatePath("/settings/documents");
  return { success: "Versión aprobada y vigente" };
});
