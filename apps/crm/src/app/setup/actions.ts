"use server";

import { createSupabaseServerClient } from "@eltanque/database";
import { redirect } from "next/navigation";
import { z } from "zod";

export interface SetupState {
  error?: string;
}

const schema = z.object({
  name: z.string().min(3, "Nombre del concesionario requerido"),
  slug: z
    .string()
    .min(3, "Slug requerido")
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones")
});

export async function createDealerAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const parsed = schema.safeParse({
    name: formData.get("name"),
    slug: formData.get("slug")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data: dealerId, error } = await supabase.rpc("create_dealer", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug
  });
  if (error) return { error: error.message };

  if (dealerId) redirect("/leads");
  return { error: "No se pudo crear el concesionario" };
}
