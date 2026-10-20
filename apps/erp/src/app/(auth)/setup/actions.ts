"use server";

import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { z } from "zod";

export interface SetupState {
  error?: string;
}

const setupSchema = z.object({
  name: z.string().min(2, "Nombre del concesionario requerido"),
  slug: z
    .string()
    .min(2, "Slug requerido")
    .regex(/^[a-z0-9-]+$/, "Solo minÃºsculas, nÃºmeros y guiones"),
  legal_name: z.string().optional(),
  issuer_document_type: z.enum(["rnc", "cedula"]).default("rnc"),
  issuer_document: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().email("Correo invÃ¡lido").optional().or(z.literal("")),
  address: z.string().optional(),
  theme_color: z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color invÃ¡lido"), z.literal("")]).default("#0ea5e9")
});

function toNullable(val: string | undefined): string | null {
  return !val || val.trim() === "" ? null : val.trim();
}

export async function createDealerAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const rawData = {
    name: formData.get("name"),
    slug: formData.get("slug"),
    legal_name: formData.get("legal_name"),
    issuer_document_type: formData.get("issuer_document_type") || "rnc",
    issuer_document: formData.get("issuer_document"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    address: formData.get("address"),
    theme_color: formData.get("theme_color") || "#0ea5e9"
  };

  const parsed = setupSchema.safeParse(rawData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { data: dealerId, error } = await supabase.rpc("create_dealer", {
    p_name: parsed.data.name,
    p_slug: parsed.data.slug,
    p_legal_name: toNullable(parsed.data.legal_name),
    p_issuer_document_type: parsed.data.issuer_document_type,
    p_issuer_document: toNullable(parsed.data.issuer_document),
    p_phone: toNullable(parsed.data.phone),
    p_email: toNullable(parsed.data.email),
    p_address: toNullable(parsed.data.address),
    p_logo_url: null,
    p_theme_color: parsed.data.theme_color
  });

  if (error) return { error: error.message };
  if (!dealerId) return { error: "No se pudo crear el espacio del concesionario" };

  const logoFile = formData.get("logo") as File | null;
  if (logoFile && logoFile.size > 0) {
    const cleanFileName = logoFile.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const storagePath = `${dealerId}/logos/${Date.now()}-${cleanFileName}`;
    const { error: uploadError } = await supabase.storage
      .from("brand-assets")
      .upload(storagePath, logoFile, { contentType: logoFile.type, upsert: true });

    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage.from("brand-assets").getPublicUrl(storagePath);
      await supabase.from("dealers").update({ logo_url: publicUrlData.publicUrl }).eq("id", dealerId);
    } else {
      return { error: `Error subiendo logo: ${uploadError.message}` };
    }
  }

  redirect("/");
}

