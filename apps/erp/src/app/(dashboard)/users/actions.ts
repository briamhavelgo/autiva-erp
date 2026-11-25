"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type UserRole, sendInvitationEmail } from "@autiva/database";
import { currentDealerId } from "@autiva/auth";
import { canManageUsers } from "@/lib/permissions";

export interface ActionResult {
  error?: string;
  success?: string;
  inviteLink?: string;
  token?: string;
}

export async function inviteUserAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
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
    return { error: "No tienes permisos para invitar usuarios" };
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const role = String(formData.get("role") ?? "viewer") as UserRole;

  if (!email) return { error: "El correo electrónico es requerido" };

  const { data: res, error } = await supabase.rpc("dealer_invite_user", {
    p_email: email,
    p_role: role
  });

  if (error) return { error: error.message };

  const inviteData = res as { id?: string; token?: string } | null;
  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";
  const inviteLink = inviteData?.token
    ? `${landingUrl}/auth/callback?next=${encodeURIComponent(`/accept-invite?token=${inviteData.token}`)}`
    : undefined;

  // Enviar la invitación con el correo de Supabase Auth (invite o magic link).
  const mail = inviteLink
    ? await sendInvitationEmail({ email, inviteUrl: inviteLink })
    : { sent: false, error: "No se pudo generar el enlace de invitación" };

  revalidatePath("/users");
  return {
    success: mail.sent
      ? `Invitación enviada a ${email}`
      : `Invitación creada para ${email}, pero el correo no se pudo enviar (${mail.error}). Copia el enlace.`,
    inviteLink,
    token: inviteData?.token
  };
}

export async function resendInvitationAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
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
    return { error: "No tienes permisos para gestionar invitaciones" };
  }

  const invitationId = String(formData.get("invitation_id") ?? "");
  if (!invitationId) return { error: "ID de invitación no proporcionado" };

  const { data: res, error } = await supabase.rpc("dealer_resend_invitation", {
    p_invitation_id: invitationId
  });

  if (error) return { error: error.message };

  const inviteData = res as { token?: string; email?: string } | null;
  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";
  const inviteLink = inviteData?.token
    ? `${landingUrl}/auth/callback?next=${encodeURIComponent(`/accept-invite?token=${inviteData.token}`)}`
    : undefined;

  const mail = inviteData?.email && inviteLink
    ? await sendInvitationEmail({ email: inviteData.email, inviteUrl: inviteLink })
    : { sent: false, error: "No se pudo generar el enlace de invitación" };

  revalidatePath("/users");
  return {
    success: mail.sent
      ? `Invitación reenviada a ${inviteData?.email ?? ""}`
      : `Invitación renovada por 7 días, pero el correo falló (${mail.error}). Copia el enlace.`,
    inviteLink
  };
}

export async function revokeInvitationAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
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
    return { error: "No tienes permisos para gestionar invitaciones" };
  }

  const invitationId = String(formData.get("invitation_id") ?? "");
  if (!invitationId) return { error: "ID de invitación no proporcionado" };

  const { error } = await supabase.rpc("dealer_revoke_invitation", {
    p_invitation_id: invitationId
  });

  if (error) return { error: error.message };

  revalidatePath("/users");
  return { success: "Invitación revocada exitosamente" };
}

export async function updateUserRoleAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const userId = String(formData.get("user_id"));
  const role = String(formData.get("role")) as UserRole;
  const supabase = await createSupabaseServerClient();

  const { data: me } = await supabase.auth.getUser();
  if (!me.user) return { error: "Sin sesión" };
  if (userId === me.user.id) return { error: "No puedes cambiar tu propio rol" };
  const { data: myProfile } = await supabase.from("profiles").select("role").eq("id", me.user.id).maybeSingle();
  if (!canManageUsers(myProfile?.role)) return { error: "No tienes permisos para gestionar usuarios" };

  const { data: target } = await supabase.from("profiles").select("dealer_id").eq("id", userId).maybeSingle();
  if (!target || target.dealer_id !== dealerId) return { error: "Usuario no encontrado" };

  const { error } = await supabase.from("profiles").update({ role }).eq("id", userId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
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
  if (userId === me.user.id) return { error: "No puedes cambiar el estado de tu propia cuenta" };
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
  revalidatePath("/users");
  return { success: isActive ? "Usuario activado" : "Usuario desactivado" };
}
