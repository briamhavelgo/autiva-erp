"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { z } from "zod";

const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

const emailSchema = z.string().trim().email("Email inválido");
const codeSchema = z.string().trim().regex(/^\d{6}$/, "El código tiene 6 dígitos");

export interface RecoveryState {
  error?: string;
  success?: string;
}

async function sendRecoveryCode(email: string): Promise<RecoveryState> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${LANDING_URL}/auth/callback?next=/profile/reset-password`
  });

  // Supabase responde igual exista o no la cuenta; no revelamos qué correos están registrados.
  if (error) return { error: "No pudimos enviar el código. Intenta de nuevo en unos minutos." };
  return { success: "Si el correo está registrado, te enviamos un código." };
}

export async function requestRecoveryCodeAction(_prev: RecoveryState, formData: FormData): Promise<RecoveryState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { error: email.error.issues[0]?.message ?? "Email inválido" };

  const res = await sendRecoveryCode(email.data);
  if (res.error) return res;

  redirect(`/forgot-password/verify?email=${encodeURIComponent(email.data)}`);
}

export async function resendRecoveryCodeAction(email: string): Promise<RecoveryState> {
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { error: "Vuelve a solicitar el código." };
  return sendRecoveryCode(parsed.data);
}

export async function verifyRecoveryCodeAction(_prev: RecoveryState, formData: FormData): Promise<RecoveryState> {
  const email = emailSchema.safeParse(formData.get("email"));
  if (!email.success) return { error: "Vuelve a solicitar el código." };

  const code = codeSchema.safeParse(formData.get("code"));
  if (!code.success) return { error: code.error.issues[0]?.message ?? "Código inválido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({ email: email.data, token: code.data, type: "recovery" });
  if (error) return { error: "El código no es válido o ya venció. Solicita uno nuevo." };

  redirect("/profile/reset-password");
}
