"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type UserRole } from "@eltanque/database";
import { currentDealerId, logAudit } from "@eltanque/auth";

export interface ActionResult {
  error?: string;
  success?: string;
}

export async function updateUserRoleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const userId = String(formData.get("user_id"));
  const role = String(formData.get("role")) as UserRole;
  const supabase = await createSupabaseServerClient();

  const { data: target } = await supabase.from("profiles").select("dealer_id").eq("id", userId).maybeSingle();
  if (!target || target.dealer_id !== dealerId) return { error: "Usuario no encontrado" };

  const { error } = await supabase.from("profiles").update({ role }).eq("id", userId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "profile", entityId: userId, meta: { role }, dealerId });
  revalidatePath("/users");
  return { success: "Rol actualizado" };
}

export async function toggleUserActiveAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const userId = String(formData.get("user_id"));
  const isActive = formData.get("is_active") === "on";
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("profiles")
    .update({ is_active: isActive })
    .eq("id", userId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "status_change", entity: "profile", entityId: userId, meta: { is_active: isActive }, dealerId });
  revalidatePath("/users");
  return { success: isActive ? "Usuario activado" : "Usuario desactivado" };
}
