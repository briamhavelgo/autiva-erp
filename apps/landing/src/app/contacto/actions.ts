"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";

export interface DemoState {
  error?: string;
  success?: string;
}

const schema = z.object({
  full_name: z.string().min(2, "Escribe tu nombre"),
  email: z.string().email("Email inválido"),
  phone: z.string().optional(),
  company: z.string().optional(),
  message: z.string().optional()
});

export async function submitDemoRequest(_prev: DemoState, formData: FormData): Promise<DemoState> {
  const parsed = schema.safeParse({
    full_name: formData.get("full_name"),
    email: formData.get("email"),
    phone: formData.get("phone"),
    company: formData.get("company"),
    message: formData.get("message")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("demo_requests").insert({
    full_name: parsed.data.full_name,
    email: parsed.data.email,
    phone: parsed.data.phone?.trim() || null,
    company: parsed.data.company?.trim() || null,
    message: parsed.data.message?.trim() || null
  });
  if (error) {
    console.error("submitDemoRequest failed", error.code);
    return { error: "No pudimos enviar la solicitud. Inténtalo de nuevo." };
  }

  return { success: "¡Gracias! Recibimos tu solicitud y te contactaremos pronto." };
}
