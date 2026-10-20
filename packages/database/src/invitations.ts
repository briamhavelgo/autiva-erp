import "server-only";

import { createSupabaseAdminClient } from "./supabase-admin";

export interface InvitationEmailResult {
  sent: boolean;
  method?: "invite" | "magic_link";
  error?: string;
}

/**
 * Envía la invitación usando los correos de Supabase Auth (SMTP del proyecto):
 * `invite` para cuentas nuevas y magic link para correos que ya existen.
 * El enlace siempre vuelve a /accept-invite con el token propio de la invitación.
 */
export async function sendInvitationEmail(params: {
  email: string;
  inviteUrl: string;
}): Promise<InvitationEmailResult> {
  try {
    const admin = createSupabaseAdminClient();
    const invite = await admin.auth.admin.inviteUserByEmail(params.email, {
      redirectTo: params.inviteUrl
    });

    if (!invite.error) return { sent: true, method: "invite" };

    // 422 = el correo ya tiene cuenta. Se envía un magic link en lugar de
    // crear otra cuenta o disfrazar el flujo como recuperación de contraseña.
    if (invite.error.status === 422) {
      const otp = await admin.auth.signInWithOtp({
        email: params.email,
        options: { shouldCreateUser: false, emailRedirectTo: params.inviteUrl }
      });
      if (!otp.error) return { sent: true, method: "magic_link" };
      return { sent: false, error: otp.error.message };
    }

    return { sent: false, error: invite.error.message };
  } catch (error) {
    return {
      sent: false,
      error: error instanceof Error ? error.message : "No se pudo enviar la invitación"
    };
  }
}
