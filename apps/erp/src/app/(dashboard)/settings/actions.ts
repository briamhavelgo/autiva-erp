"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseServerClient, encryptSecret } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { P12Reader } from "dgii-ecf";
import { validateDocument, type DocumentKind } from "@/lib/document-validation";
import { ECF_SEQUENCE_TYPES, validateEcfSequence, type EcfSequenceType } from "@/lib/ecf-lifecycle";
import { withPermission } from "@/lib/server-action";

function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function todayInSantoDomingo(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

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

export const updateEcfPolicyAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const mandatoryValue = String(formData.get("ecf_mandatory_at") ?? "").trim();
  const mandatoryAt = mandatoryValue || null;
  if (mandatoryAt && !isDateOnly(mandatoryAt)) return { error: "La fecha de obligatoriedad e-CF no es válida." };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: queryError } = await supabase
    .from("ecf_sequences")
    .select("ecf_type, current")
    .eq("dealer_id", dealerId);
  if (queryError) return { error: queryError.message };

  const today = todayInSantoDomingo();
  const updates: Array<{
    dealer_id: string;
    ecf_type: EcfSequenceType;
    range_start: number;
    range_end: number;
    expires_at: string;
    enabled: boolean;
  }> = [];
  const disable: EcfSequenceType[] = [];

  for (const ecfType of ECF_SEQUENCE_TYPES) {
    const startValue = String(formData.get(`${ecfType}_range_start`) ?? "").trim();
    const endValue = String(formData.get(`${ecfType}_range_end`) ?? "").trim();
    const expiresAt = String(formData.get(`${ecfType}_expires_at`) ?? "").trim();
    const enabled = formData.get(`${ecfType}_enabled`) === "on";
    const previous = existing?.find((sequence) => sequence.ecf_type === ecfType);

    if (!startValue && !endValue && !expiresAt && !enabled) {
      if (previous) disable.push(ecfType);
      continue;
    }
    if (!startValue || !endValue) {
      if (enabled) return { error: `${ecfType}: configura el inicio y el final del rango autorizado.` };
      if (previous && !startValue && !endValue) {
        disable.push(ecfType);
        continue;
      }
      return { error: `${ecfType}: el inicio y el final del rango deben estar completos.` };
    }

    const rangeStart = Number(startValue);
    const rangeEnd = Number(endValue);
    const current = Number(previous?.current ?? 0);
    if (expiresAt && !isDateOnly(expiresAt)) {
      return { error: `${ecfType}: la fecha de vencimiento no es válida.` };
    }
    if (!expiresAt) return { error: `${ecfType}: indica la fecha de vencimiento de la autorización.` };
    const validation = validateEcfSequence({
      ecfType,
      rangeStart,
      rangeEnd,
      current,
      expiresAt: enabled ? expiresAt || null : null,
      today
    });
    if (!validation.valid && (enabled || (validation.reason !== "EXHAUSTED" && validation.reason !== "EXPIRED"))) {
      const message = validation.reason === "EXHAUSTED"
        ? `${ecfType}: el rango está agotado; solicita un nuevo rango autorizado antes de emitir.`
        : validation.reason === "EXPIRED"
          ? `${ecfType}: la fecha de vencimiento debe ser válida y no haber vencido.`
          : `${ecfType}: el rango debe contener números enteros entre 1 y 9,999,999,999.`;
      return { error: message };
    }

    updates.push({
      dealer_id: dealerId,
      ecf_type: ecfType,
      range_start: rangeStart,
      range_end: rangeEnd,
      expires_at: expiresAt,
      enabled
    });
  }

  for (const ecfType of disable) {
    const { error } = await supabase
      .from("ecf_sequences")
      .update({ enabled: false })
      .eq("dealer_id", dealerId)
      .eq("ecf_type", ecfType);
    if (error) return { error: error.message };
  }

  if (updates.length > 0) {
    const { error } = await supabase.from("ecf_sequences").upsert(updates, { onConflict: "dealer_id,ecf_type" });
    if (error) return { error: error.message };
  }

  const { error: dealerError } = await supabase
    .from("dealers")
    .update({ ecf_mandatory_at: mandatoryAt })
    .eq("id", dealerId);
  if (dealerError) return { error: dealerError.message };

  await logAudit({
    action: "update",
    entity: "dealer_ecf_policy",
    entityId: dealerId,
    meta: { ecf_mandatory_at: mandatoryAt, configured_sequences: updates.map(({ ecf_type }) => ecf_type) },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  return { success: "Rangos y fecha de obligatoriedad e-CF actualizados" };
});

export const createEcfContingencyAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const reference = String(formData.get("reference") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const validFrom = String(formData.get("valid_from") ?? "").trim();
  const validUntil = String(formData.get("valid_until") ?? "").trim();
  const file = formData.get("authorization_document");

  if (reference.length < 1 || reference.length > 120) return { error: "La referencia de autorización DGII debe tener entre 1 y 120 caracteres." };
  if (reason.length < 5 || reason.length > 1000) return { error: "Explica la contingencia en 5 a 1,000 caracteres." };
  if (!isDateOnly(validFrom) || !isDateOnly(validUntil) || validUntil < validFrom) return { error: "El período de la contingencia debe contener fechas válidas y estar en orden." };
  if (!(file instanceof File) || file.size === 0 || file.size > 10 * 1024 * 1024) return { error: "Adjunta la autorización DGII en PDF (máximo 10 MB)." };
  if (file.type && file.type !== "application/pdf") return { error: "El soporte de contingencia debe ser un PDF." };
  const signature = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (new TextDecoder().decode(signature) !== "%PDF-") return { error: "El archivo no contiene una firma PDF válida." };

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const documentPath = `${dealerId}/ecf-contingencies/${randomUUID()}.pdf`;
  const { error: uploadError } = await admin.storage
    .from("tax-documents")
    .upload(documentPath, file, { contentType: "application/pdf", upsert: false });
  if (uploadError) return { error: `No se pudo guardar la autorización DGII: ${uploadError.message}` };

  const { data, error } = await supabase
    .from("ecf_contingency_authorizations")
    .insert({
      dealer_id: dealerId,
      reference,
      reason,
      valid_from: validFrom,
      valid_until: validUntil,
      document_path: documentPath,
      authorized_by: userId
    })
    .select("id")
    .single();
  if (error) {
    await admin.storage.from("tax-documents").remove([documentPath]);
    return { error: error.message };
  }

  await logAudit({
    action: "create",
    entity: "ecf_contingency_authorization",
    entityId: data.id,
    meta: { reference, valid_from: validFrom, valid_until: validUntil },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  return { success: "Autorización de contingencia DGII registrada con su soporte" };
});

export const revokeEcfContingencyAction = withPermission("settings", async (formData: FormData, dealerId: string, userId: string) => {
  const authorizationId = String(formData.get("authorization_id") ?? "");
  if (!z.string().uuid().safeParse(authorizationId).success) return { error: "Autorización de contingencia no válida." };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("ecf_contingency_authorizations")
    .update({ revoked_at: new Date().toISOString(), revoked_by: userId })
    .eq("id", authorizationId)
    .eq("dealer_id", dealerId)
    .is("revoked_at", null)
    .select("id, reference")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "La autorización ya fue revocada o no pertenece a este concesionario." };

  await logAudit({
    action: "update",
    entity: "ecf_contingency_authorization",
    entityId: data.id,
    meta: { event: "revoked", reference: data.reference },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  return { success: "Autorización de contingencia revocada" };
});
