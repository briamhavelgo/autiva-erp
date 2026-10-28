"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { newPasswordSchema } from "@/lib/password-rules";

export interface ProfileActionState {
  error?: string;
  success?: string;
}

const personalDataSchema = z.object({
  fullName: z.string().min(2, "El nombre completo debe tener al menos 2 caracteres"),
  phone: z.string().optional()
});

export async function updatePersonalDataAction(
  _prev: ProfileActionState,
  formData: FormData
): Promise<ProfileActionState> {
  const parsed = personalDataSchema.safeParse({
    fullName: formData.get("fullName"),
    phone: formData.get("phone") || undefined
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "No autenticado. Inicia sesión nuevamente." };
  }

  const cleanPhone = parsed.data.phone ? parsed.data.phone.trim() : null;

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName.trim(),
      phone: cleanPhone
    })
    .eq("id", user.id);

  if (profileError) {
    return { error: `Error al actualizar perfil: ${profileError.message}` };
  }

  // Sincronizar metadata en auth.users
  await supabase.auth.updateUser({
    data: { full_name: parsed.data.fullName.trim() }
  });

  revalidatePath("/profile");
  return { success: "Datos personales actualizados correctamente." };
}

export async function uploadAvatarAction(
  formData: FormData
): Promise<ProfileActionState & { avatarUrl?: string }> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Selecciona una imagen válida." };
  }
  if (file.size > 3 * 1024 * 1024) {
    return { error: "La imagen supera el límite máximo de 3 MB." };
  }
  if (!file.type.startsWith("image/")) {
    return { error: "El archivo debe ser una imagen." };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "No autenticado." };
  }

  const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${user.id}/avatar-${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(path, file, { upsert: true, contentType: file.type });

  if (uploadError) {
    return { error: `Error al subir imagen: ${uploadError.message}` };
  }

  const { data: publicData } = supabase.storage.from("avatars").getPublicUrl(path);
  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: publicData.publicUrl })
    .eq("id", user.id);

  if (error) {
    return { error: `Error al actualizar avatar: ${error.message}` };
  }

  revalidatePath("/profile");
  return { success: "Foto de perfil actualizada correctamente.", avatarUrl: publicData.publicUrl };
}

export async function updateAvatarAction(avatarUrl: string | null): Promise<ProfileActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "No autenticado." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: avatarUrl })
    .eq("id", user.id);

  if (error) {
    return { error: `Error al actualizar avatar: ${error.message}` };
  }

  revalidatePath("/profile");
  return {
    success: avatarUrl ? "Foto de perfil actualizada correctamente." : "Foto de perfil eliminada."
  };
}

export async function sendPasswordChangeCodeAction(): Promise<ProfileActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { error: "No autenticado. Inicia sesión nuevamente." };
  }

  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
    redirectTo: `${landingUrl}/auth/callback?next=/profile/reset-password`
  });

  if (error) {
    return { error: `No se pudo enviar el código: ${error.message}` };
  }

  return { success: "Enviamos un código de verificación a tu correo." };
}

const changePasswordCodeSchema = z.string().trim().regex(/^\d{6}$/, "El código tiene 6 dígitos");

export async function changePasswordWithCodeAction(
  _prev: ProfileActionState,
  formData: FormData
): Promise<ProfileActionState> {
  const code = changePasswordCodeSchema.safeParse(formData.get("code"));
  if (!code.success) {
    return { error: code.error.issues[0]?.message ?? "Código inválido" };
  }

  const parsed = newPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword")
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { error: "No autenticado. Inicia sesión nuevamente." };
  }

  // verifyOtp y no nonce: Supabase no valida el nonce en sesiones recientes (<24 h)
  const { error: verifyError } = await supabase.auth.verifyOtp({
    email: user.email,
    token: code.data,
    type: "recovery"
  });
  if (verifyError) {
    return { error: "El código no es válido o ya venció. Solicita uno nuevo." };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password
  });

  if (error) {
    return { error: `Error al actualizar contraseña: ${error.message}` };
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) {
    return { success: "Contraseña actualizada. No pudimos cerrar las otras sesiones; hazlo desde esta sección." };
  }

  return { success: "Contraseña actualizada. Cerramos tus sesiones en otros dispositivos." };
}

export async function signOutOthersAction(): Promise<ProfileActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "No autenticado." };
  }

  const { error } = await supabase.auth.signOut({ scope: "others" });

  if (error) {
    return { error: `Error al revocar sesiones: ${error.message}` };
  }

  return {
    success: "Se han cerrado las sesiones en todos los demás dispositivos de forma segura."
  };
}
