"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@eltanque/database";
import { currentDealerId, getSession, logAudit } from "@eltanque/auth";
import type { ActionResult } from "@/lib/use-toast-action";

export async function createBranchAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function createSopAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function createDocumentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const name = String(formData.get("title") ?? "").trim();
  if (name.length < 2) return { error: "Título requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("documents")
    .insert({
      dealer_id: dealerId,
      name,
      category: String(formData.get("category") ?? "general").trim() || "general",
      file_path: String(formData.get("file_path") ?? "").trim() || null,
      mime: String(formData.get("mime_type") ?? "").trim() || null,
      size: null,
      uploaded_by: (await getSession())?.profile?.id ?? null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "document", entityId: data.id, dealerId });
  revalidatePath("/branches");
  return { success: "Documento registrado" };
}
