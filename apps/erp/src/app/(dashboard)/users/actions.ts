"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type UserRole } from "@autiva/database";
import { currentDealerId, logAudit } from "@autiva/auth";
import { canManageUsers } from "@/lib/permissions";

export interface ActionResult {
  error?: string;
  success?: string;
}

export async function createUserAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supabase = await createSupabaseServerClient();
  const { data: me } = await supabase.auth.getUser();
  if (!me.user) return { error: "Sin sesión" };
  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", me.user.id)
    .maybeSingle();
  if (!profile || !canManageUsers(profile.role)) {
    return { error: "No tienes permisos para crear usuarios" };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const fullName = String(formData.get("full_name") ?? "").trim();
  const role = String(formData.get("role") ?? "viewer") as UserRole;
  if (!email || !password) return { error: "Email y contraseña son requeridos" };

  const { data: created, error } = await supabase.rpc("dealer_create_user", {
    p_email: email,
    p_password: password,
    p_full_name: fullName,
    p_role: role
  });
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "profile", entityId: String(created), meta: { email, role }, dealerId });
  revalidatePath("/users");
  return { success: "Usuario creado" };
}

export async function updateUserRoleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const userId = String(formData.get("user_id"));
  const role = String(formData.get("role")) as UserRole;
  const supabase = await createSupabaseServerClient();

  const { data: me } = await supabase.auth.getUser();
  if (!me.user) return { error: "Sin sesión" };
  const { data: myProfile } = await supabase.from("profiles").select("role").eq("id", me.user.id).maybeSingle();
  if (!canManageUsers(myProfile?.role)) return { error: "No tienes permisos para gestionar usuarios" };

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

  const { data: me } = await supabase.auth.getUser();
  if (!me.user) return { error: "Sin sesión" };
  const { data: myProfile } = await supabase.from("profiles").select("role").eq("id", me.user.id).maybeSingle();
  if (!canManageUsers(myProfile?.role)) return { error: "No tienes permisos para gestionar usuarios" };

  const { data: target } = await supabase.from("profiles").select("dealer_id").eq("id", userId).maybeSingle();
  if (!target || target.dealer_id !== dealerId) return { error: "Usuario no encontrado" };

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
