"use server";

import { createSupabaseServerClient, type Database } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { issuerSchema } from "@/lib/issuer-schema";

export interface SetupState {
  error?: string;
}

const THEME_COLOR = /^#[0-9a-fA-F]{6}$/;

function readThemeColor(formData: FormData): string {
  const value = String(formData.get("theme_color") ?? "");
  return THEME_COLOR.test(value) ? value : "#0ea5e9";
}

function readIssuer(formData: FormData) {
  return issuerSchema.safeParse({
    name: formData.get("name"),
    legal_name: formData.get("legal_name"),
    document_type: formData.get("issuer_document_type"),
    document: formData.get("issuer_document"),
    address: formData.get("address"),
    phone: formData.get("phone"),
    email: formData.get("email")
  });
}

async function uploadLogo(dealerId: string, formData: FormData): Promise<{ url?: string; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const logoFile = formData.get("logo") as File | null;
  if (!logoFile || logoFile.size === 0) return {};

  const cleanFileName = logoFile.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${dealerId}/logos/${Date.now()}-${cleanFileName}`;
  const { error } = await supabase.storage
    .from("brand-assets")
    .upload(storagePath, logoFile, { contentType: logoFile.type, upsert: true });

  if (error) return { error: `Error subiendo logo: ${error.message}` };
  const { data } = supabase.storage.from("brand-assets").getPublicUrl(storagePath);
  return { url: data.publicUrl };
}

export async function createDealerAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const slug = z
    .string()
    .trim()
    .min(2, "Slug requerido")
    .regex(/^[a-z0-9-]+$/, "Solo minúsculas, números y guiones")
    .safeParse(formData.get("slug"));
  if (!slug.success) return { error: slug.error.issues[0]?.message ?? "Slug inválido" };

  const issuer = readIssuer(formData);
  if (!issuer.success) return { error: issuer.error.issues[0]?.message ?? "Datos del emisor inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: dealerId, error } = await supabase.rpc("create_dealer", {
    p_name: issuer.data.name,
    p_slug: slug.data,
    p_legal_name: issuer.data.legal_name,
    p_issuer_document_type: issuer.data.document_type,
    p_issuer_document: issuer.data.document,
    p_phone: issuer.data.phone,
    p_email: issuer.data.email,
    p_address: issuer.data.address,
    p_logo_url: null,
    p_theme_color: readThemeColor(formData)
  });

  if (error) return { error: error.message };
  if (!dealerId) return { error: "No se pudo crear el espacio del concesionario" };

  await logAudit({ action: "create", entity: "dealer", entityId: dealerId, dealerId });

  const logo = await uploadLogo(dealerId, formData);
  if (logo.error) return { error: logo.error };
  if (logo.url) {
    await supabase.from("dealers").update({ logo_url: logo.url }).eq("id", dealerId);
  }

  redirect("/");
}

export async function completeDealerSetupAction(_prev: SetupState, formData: FormData): Promise<SetupState> {
  const session = await getSession();
  if (!session?.profile.dealer_id || !session.dealer) return { error: "Sin concesionario" };
  if (session.profile.role !== "owner") return { error: "Solo el owner puede completar la configuración del concesionario." };
  if (session.dealer.setup_completed_at) redirect("/");

  const issuer = readIssuer(formData);
  if (!issuer.success) return { error: issuer.error.issues[0]?.message ?? "Datos del emisor inválidos" };

  const dealerId = session.profile.dealer_id;
  const logo = await uploadLogo(dealerId, formData);
  if (logo.error) return { error: logo.error };

  const supabase = await createSupabaseServerClient();
  const update: Database["public"]["Tables"]["dealers"]["Update"] = {
    name: issuer.data.name,
    legal_name: issuer.data.legal_name,
    issuer_document_type: issuer.data.document_type,
    issuer_document: issuer.data.document,
    rnc: issuer.data.document_type === "rnc" ? issuer.data.document : null,
    address: issuer.data.address,
    phone: issuer.data.phone,
    email: issuer.data.email,
    theme_color: readThemeColor(formData),
    setup_completed_at: new Date().toISOString()
  };
  if (logo.url) update.logo_url = logo.url;

  const { error } = await supabase.from("dealers").update(update).eq("id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "dealer_setup",
    entityId: dealerId,
    meta: { fields: ["name", "legal_name", "issuer_document", "address", "phone", "email", "theme_color"] },
    dealerId
  });

  redirect("/");
}
