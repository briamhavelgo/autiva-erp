"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { z } from "zod";
import { passwordSchema } from "@/lib/password-rules";

const ERP_URL = process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002";

const acceptInviteSchema = z.object({
  token: z.string().min(1, "Token de invitación requerido"),
  fullName: z.string().min(2, "El nombre completo debe tener al menos 2 caracteres"),
  phone: z.string().optional(),
  password: passwordSchema,
  confirmPassword: z.string().min(1, "Confirma tu contraseña")
}).refine((data) => data.password === data.confirmPassword, {
  message: "Las contraseñas no coinciden",
  path: ["confirmPassword"]
});

export interface AcceptInviteState {
  error?: string;
  success?: string;
}

export async function acceptInviteAction(_prev: AcceptInviteState, formData: FormData): Promise<AcceptInviteState> {
  const parsed = acceptInviteSchema.safeParse({
    token: formData.get("token"),
    fullName: formData.get("fullName"),
    phone: formData.get("phone") || undefined,
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword")
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  }

  const supabase = await createSupabaseServerClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: res, error: rpcError } = await supabase.rpc("accept_dealer_invitation", {
    p_token: parsed.data.token,
    p_full_name: parsed.data.fullName,
    p_password: parsed.data.password,
    p_phone: parsed.data.phone ?? null
  });

  if (rpcError) {
    if (rpcError.message.includes("Se requiere una sesión verificada del correo invitado")) {
      return { error: "Esta cuenta ya fue creada por la invitación. Solicita al administrador que reenvíe el enlace de verificación antes de completar el registro." };
    }
    return { error: rpcError.message };
  }

  const result = res as { success?: boolean; email?: string } | null;
  if (!result || !result.success || !result.email) {
    return { error: "No se pudo procesar la invitación" };
  }

  if (user?.email?.trim().toLowerCase() === result.email.trim().toLowerCase()) {
    const { error: passwordError } = await supabase.auth.updateUser({ password: parsed.data.password });
    if (passwordError) {
      return { error: `Invitación vinculada, pero no se pudo guardar la contraseña. Usa recuperación de contraseña desde el login del ERP. (${passwordError.message})` };
    }
  }

  redirect(`${ERP_URL.replace(/\/$/, "")}/login`);
}
