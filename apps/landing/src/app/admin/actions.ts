"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@eltanque/database";

export interface ProvisionState {
  error?: string;
  success?: string;
}

const schema = z.object({
  email: z.string().email("Email inválido"),
  password: z.string().min(8, "Mínimo 8 caracteres"),
  name: z.string().min(3, "Nombre del concesionario requerido"),
  slug: z.string().min(3, "Slug requerido").regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones")
});

export async function provisionAction(_prev: ProvisionState, formData: FormData): Promise<ProvisionState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    name: formData.get("name"),
    slug: formData.get("slug")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("provision_demo", {
    p_email: parsed.data.email,
    p_password: parsed.data.password,
    p_name: parsed.data.name,
    p_slug: parsed.data.slug
  });
  if (error) return { error: error.message };

  revalidatePath("/admin");
  return { success: `Concesionario listo (${data}). Credenciales: ${parsed.data.email}` };
}
