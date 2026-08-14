"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { revalidatePath } from "next/cache";
import { z } from "zod";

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

export async function requestPasswordResetAction(): Promise<ProfileActionState> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { error: "No se encontró el correo electrónico del usuario autenticado." };
  }

  const landingUrl = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

  const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
    redirectTo: `${landingUrl}/auth/callback?next=/profile/reset-password`
  });

  if (error) {
    return { error: `Error al enviar correo de restablecimiento: ${error.message}` };
  }

  return {
    success: `Se ha enviado un enlace seguro para restablecer tu contraseña a ${user.email}. Por favor revisa tu bandeja de entrada.`
  };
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
