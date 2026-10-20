"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { newPasswordSchema } from "@/lib/password-rules";

export interface ResetPasswordState {
  error?: string;
  success?: string;
}

export async function resetPasswordAction(
  _prev: ResetPasswordState,
  formData: FormData
): Promise<ResetPasswordState> {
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

  if (!user) {
    return {
      error: "La sesión de recuperación ha expirado o no es válida. Por favor solicita un nuevo código."
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password
  });

  if (error) {
    return { error: `Error al actualizar contraseña: ${error.message}` };
  }

  const { error: signOutError } = await supabase.auth.signOut({ scope: "others" });
  if (signOutError) {
    return { success: "Contraseña actualizada. No pudimos cerrar las otras sesiones; hazlo desde tu perfil." };
  }

  return {
    success: "Contraseña actualizada exitosamente. Puedes continuar usando Autiva con tu nueva clave."
  };
}
