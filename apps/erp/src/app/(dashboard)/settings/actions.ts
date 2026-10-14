"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, encryptSecret } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { P12Reader } from "dgii-ecf";
import { validateDocument, type DocumentKind } from "@/lib/document-validation";
import { withPermission } from "@/lib/server-action";

const issuerSchema = z.object({
  name: z.string().trim().min(2, "Nombre comercial requerido"),
  legal_name: z.string().trim().min(2, "Razón social requerida"),
  document_type: z.enum(["rnc", "cedula"]),
  document: z.string().trim().transform((value) => value.replace(/\D/g, "")),
  address: z.string().trim().min(5, "Dirección requerida"),
  phone: z.string().trim().refine((value) => value.split(" / ").every((phone) => phone.length >= 7), "Teléfono inválido").transform((value) => value.split(" / ").map((phone) => phone.replace(/\D/g, "")).join(" / ")),
  email: z.string().trim().email("Correo electrónico inválido"),
}).superRefine((value, ctx) => {
  if (!validateDocument(value.document, value.document_type as DocumentKind).verified) {
    ctx.addIssue({ code: "custom", path: ["document"], message: value.document_type === "rnc" ? "RNC inválido" : "Cédula inválida" });
  }
});

export const updateIssuerAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const phones = formData.getAll("phone").map((value) => String(value).replace(/\D/g, "")).filter(Boolean);
  const parsed = issuerSchema.safeParse({
    name: formData.get("name"),
    legal_name: formData.get("legal_name"),
    document_type: formData.get("document_type"),
    document: formData.get("document"),
    address: formData.get("address"),
    phone: phones.join(" / "),
    email: formData.get("email"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos del emisor inválidos" };

  const supabase = await createSupabaseServerClient();
  let logoUrl: string | undefined = undefined;

  const logoFile = formData.get("logo") as File | null;
  if (logoFile && logoFile.size > 0) {
    const cleanFileName = logoFile.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const storagePath = `${dealerId}/logos/${Date.now()}-${cleanFileName}`;
    const { error: uploadError } = await supabase.storage
      .from("documents")
      .upload(storagePath, logoFile, { contentType: logoFile.type, upsert: true });

    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage.from("documents").getPublicUrl(storagePath);
      logoUrl = publicUrlData.publicUrl;
    } else {
      return { error: `Error subiendo logo: ${uploadError.message}` };
    }
  }

  const updateData: Record<string, unknown> = {
    name: parsed.data.name,
    legal_name: parsed.data.legal_name,
    issuer_document_type: parsed.data.document_type,
    issuer_document: parsed.data.document,
    rnc: parsed.data.document_type === "rnc" ? parsed.data.document : null,
    address: parsed.data.address,
    phone: parsed.data.phone,
    email: parsed.data.email
  };

  if (logoUrl !== undefined) updateData.logo_url = logoUrl;

  const { error } = await supabase
    .from("dealers")
    .update(updateData)
    .eq("id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "dealer_issuer",
    entityId: dealerId,
    meta: { fields: Object.keys(parsed.data) },
    dealerId,
    actorId: userId
  });

  revalidatePath("/settings");
  revalidatePath("/");
  return { success: "Datos del emisor y personalización actualizados" };
});

const MAX_CERT_BYTES = 1024 * 1024;

export const updateEcfCertAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const supabase = await createSupabaseServerClient();

  const { data: dealer } = await supabase
    .from("dealers")
    .select("ecf_enabled, ecf_cert_enc")
    .eq("id", dealerId)
    .single();
  if (!dealer) return { error: "No se encontró el concesionario" };

  const enable = formData.get("ecf_enabled") === "on";
  const file = formData.get("ecf_cert");
  const passphrase = String(formData.get("ecf_cert_pass") ?? "");

  const update: Record<string, unknown> = { ecf_enabled: enable };

  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_CERT_BYTES) return { error: "El archivo .p12 supera el máximo de 1 MB" };
    if (!passphrase) return { error: "La passphrase del certificado es obligatoria" };

    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    try {
      const reader = new P12Reader(passphrase);
      const info = reader.getCertificateInfoFromBase64(base64);
      const keys = reader.getKeyFromStringBase64(base64);
      if (!keys.key || !keys.cert) throw new Error("Certificado sin clave privada utilizable");

      if (info.validTo.getTime() < Date.now()) {
        return { error: `El certificado está vencido (venció el ${info.validTo.toISOString().slice(0, 10)}). Sube un certificado vigente.` };
      }

      update.ecf_cert_enc = encryptSecret(base64);
      update.ecf_cert_pass_enc = encryptSecret(passphrase);
      update.ecf_cert_meta = {
        subject: info.subject,
        issuer: info.issuer,
        valid_from: info.validFrom.toISOString(),
        valid_to: info.validTo.toISOString(),
        serial_number: info.serialNumber,
        uploaded_at: new Date().toISOString()
      };
    } catch {
      return { error: "No se pudo leer el certificado. Verifica que el archivo sea el .p12 correcto y que la passphrase sea válida." };
    }
  } else if (enable && !dealer.ecf_cert_enc) {
    return { error: "Sube el certificado .p12 antes de habilitar la facturación electrónica" };
  }

  const { error } = await supabase.from("dealers").update(update).eq("id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "dealer_ecf",
    entityId: dealerId,
    meta: { enabled: enable, cert_updated: file instanceof File && file.size > 0 },
    dealerId,
    actorId: userId
  });

  revalidatePath("/settings");
  return { success: "Configuración e-CF actualizada" };
});
