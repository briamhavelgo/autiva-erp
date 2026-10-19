"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { z } from "zod";
import { passwordSchema } from "@/lib/password-rules";

const ERP_URL = process.env.NEXT_PUBLIC_ERP_URL;

const credentialsSchema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(6, "Mínimo 6 caracteres")
});

const signupSchema = z.object({
  email: z.string().email("Email inválido"),
  password: passwordSchema,
  fullName: z.string().min(2, "Nombre requerido")
});

export interface FormState {
  error?: string;
  success?: string;
}

export async function loginAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password
  });
  if (error) return { error: "Credenciales inválidas" };

  const { data: isAdmin } = await supabase.rpc("is_superadmin");
  if (isAdmin) redirect("/admin");
  redirect(ERP_URL ?? "/");
}

export async function signupAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signupSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    fullName: formData.get("fullName")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: { full_name: parsed.data.fullName } }
  });
  if (error) return { error: error.message };
  if (!data.user) return { error: "No se pudo crear el usuario" };
  if (!data.session) {
    return { success: "Cuenta creada. Revisa tu correo para confirmarla antes de entrar." };
  }
  redirect(`${ERP_URL ?? ""}/setup`);
}

export async function logoutAction() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}
