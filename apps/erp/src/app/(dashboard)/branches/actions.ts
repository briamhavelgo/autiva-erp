"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";

export const createBranchAction = withPermission("branches.edit", async (formData: FormData, dealerId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Nombre requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("branches")
    .insert({
      dealer_id: dealerId,
      name,
      address: String(formData.get("address") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "branch", entityId: data.id, dealerId });
  revalidatePath("/branches");
  return { success: "Oficina creada" };
});

export const updateBranchAction = withPermission("branches.edit", async (formData: FormData, dealerId: string) => {
  const branchId = String(formData.get("branch_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!branchId) return { error: "Oficina no encontrada" };
  if (name.length < 2) return { error: "Nombre requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("branches")
    .update({
      name,
      address: String(formData.get("address") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null
    })
    .eq("id", branchId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "Oficina no encontrada" };
  await logAudit({ action: "update", entity: "branch", entityId: branchId, dealerId });
  revalidatePath("/branches");
  return { success: "Oficina actualizada" };
});

export const createSopAction = withPermission("branches.sops", async (formData: FormData, dealerId: string) => {
  const title = String(formData.get("title") ?? "").trim();
  if (title.length < 2) return { error: "Título requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sops")
    .insert({
      dealer_id: dealerId,
      title,
      category: String(formData.get("category") ?? "operaciones").trim() || "operaciones",
      body: String(formData.get("content") ?? "").trim() || null,
      updated_by: (await getSession())?.profile?.id ?? null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "sop", entityId: data.id, dealerId });
  revalidatePath("/branches");
  return { success: "SOP guardado" };
});

export const updateSopAction = withPermission("branches.sops", async (formData: FormData, dealerId: string, userId: string) => {
  const sopId = String(formData.get("sop_id") ?? "");
  const title = String(formData.get("title") ?? "").trim();
  if (!sopId) return { error: "SOP no encontrado" };
  if (title.length < 2) return { error: "Título requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("sops")
    .update({
      title,
      category: String(formData.get("category") ?? "operaciones").trim() || "operaciones",
      body: String(formData.get("content") ?? "").trim() || null,
      updated_by: userId
    })
    .eq("id", sopId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "SOP no encontrado" };
  await logAudit({ action: "update", entity: "sop", entityId: sopId, dealerId });
  revalidatePath("/branches");
  return { success: "SOP actualizado" };
});

export const createDocumentAction = withPermission("branches.documents", async (formData: FormData, dealerId: string) => {
  const name = String(formData.get("title") ?? "").trim();
  if (name.length < 2) return { error: "Título requerido" };

  const file = formData.get("file") as File | null;
  let filePath: string | null = String(formData.get("file_path") ?? "").trim() || null;
  let mime: string | null = String(formData.get("mime_type") ?? "").trim() || null;
  let size: number | null = null;

  const supabase = await createSupabaseServerClient();

  if (file && file.size > 0) {
    const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const validationError = validateDocumentFile({ name: file.name, type: file.type, size: file.size, bytes: head });
    if (validationError) return { error: validationError };

    const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const storagePath = `${dealerId}/documents/${Date.now()}-${cleanFileName}`;
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, file, { contentType: file.type, upsert: true });

    if (uploadError) {
      return { error: `Error al subir archivo: ${uploadError.message}` };
    }

    filePath = storagePath;
    mime = file.type || mime;
    size = file.size;
  }

  if (!filePath) {
    return { error: "Debe seleccionar un archivo para subir" };
  }

  const { data, error } = await supabase
    .from("documents")
    .insert({
      dealer_id: dealerId,
      name,
      category: String(formData.get("category") ?? "general").trim() || "general",
      file_path: filePath,
      mime,
      size,
      uploaded_by: (await getSession())?.profile?.id ?? null
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "document", entityId: data.id, dealerId });
  revalidatePath("/branches");
  return { success: "Documento registrado" };
});

export const deleteDocumentAction = withPermission("branches.documents", async (formData: FormData, dealerId: string) => {
  const docId = String(formData.get("document_id") ?? "");
  if (!docId) return { error: "ID de documento requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: doc, error: fetchError } = await supabase
    .from("documents")
    .select("id, file_path, sale_order_id")
    .eq("id", docId)
    .eq("dealer_id", dealerId)
    .single();

  if (fetchError || !doc) return { error: "Documento no encontrado" };
  if (doc.sale_order_id) return { error: "Este documento pertenece a una venta y no se puede eliminar." };

  if (doc.file_path) {
    const storagePath = doc.file_path.startsWith("http")
      ? doc.file_path.match(/\/documents\/(.+)$/)?.[1] ?? null
      : doc.file_path;
    if (storagePath) {
      await supabase.storage.from("documents").remove([decodeURIComponent(storagePath)]);
    }
  }

  const { error: deleteError } = await supabase.from("documents").delete().eq("id", docId).eq("dealer_id", dealerId);
  if (deleteError) return { error: deleteError.message };

  await logAudit({ action: "delete", entity: "document", entityId: docId, dealerId });
  revalidatePath("/branches");
  return { success: "Documento eliminado" };
});
