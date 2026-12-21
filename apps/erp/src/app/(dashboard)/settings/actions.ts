"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseServerClient, encryptSecret } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { P12Reader } from "dgii-ecf";
import { ECF_SEQUENCE_TYPES, validateEcfSequence, type EcfSequenceType } from "@/lib/ecf-lifecycle";
import { issuerSchema } from "@/lib/issuer-schema";
import { isProfessionalApprovalPdf } from "@/lib/sale-fee-policy-evidence";
import { buildSaleFeePolicyDraftRules, type SaleFeeOriginClass } from "@/lib/sale-fee-policy-draft";
import { isSellableVehicleStatus } from "@/lib/vehicle-sale-status";
import { withPermission } from "@/lib/server-action";
import { SALE_DOCUMENT_LABELS, SALE_DOCUMENT_LITERAL_LISTS, type SaleDocumentModality } from "@/lib/sale-document-requirements";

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

export const updateIssuerAction = withPermission("settings.issuer", async (formData: FormData, dealerId: string, userId: string) => {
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
      .from("brand-assets")
      .upload(storagePath, logoFile, { contentType: logoFile.type, upsert: true });

    if (!uploadError) {
      const { data: publicUrlData } = supabase.storage.from("brand-assets").getPublicUrl(storagePath);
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

export const updateEcfCertAction = withPermission("settings.ecf", async (formData: FormData, dealerId: string, userId: string) => {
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

export const updateEcfPolicyAction = withPermission("settings.ecf", async (formData: FormData, dealerId: string, userId: string) => {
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

  const { error: policyError } = await supabase.rpc("save_ecf_policy", {
    p_dealer_id: dealerId,
    p_sequences: updates,
    p_disable: disable
  });
  if (policyError) return { error: policyError.message };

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

export const createEcfContingencyAction = withPermission("settings.ecf", async (formData: FormData, dealerId: string, userId: string) => {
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

export const revokeEcfContingencyAction = withPermission("settings.ecf", async (formData: FormData, dealerId: string, userId: string) => {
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

export const updateAlertSettingsAction = withPermission("settings.alerts", async (formData: FormData, dealerId: string) => {
  const parsed = z
    .object({
      low_stock_threshold: z.coerce.number().int().min(0).max(100),
      aged_days: z.coerce.number().int().min(1).max(365)
    })
    .safeParse({
      low_stock_threshold: formData.get("low_stock_threshold"),
      aged_days: formData.get("aged_days")
    });
  if (!parsed.success) return { error: "Usa un umbral entre 0 y 100 y una antigüedad entre 1 y 365 días." };

  const supabase = await createSupabaseServerClient();
  const { data: dealer, error: readError } = await supabase.from("dealers").select("settings").eq("id", dealerId).maybeSingle();
  if (readError || !dealer) return { error: "No se encontró el concesionario" };

  // El spread conserva otras claves de settings; solo se tipan las dos de alertas.
  const currentSettings = (dealer.settings ?? {}) as { low_stock_threshold?: number; aged_days?: number };
  const { error } = await supabase
    .from("dealers")
    .update({ settings: { ...currentSettings, ...parsed.data } })
    .eq("id", dealerId);
  if (error) return { error: error.message };

  revalidatePath("/settings");
  return { success: "Preferencias de alertas guardadas" };
});

const saleFeePolicyDraftSchema = z.object({
  proposed_valid_from: z.string().nullable().refine((value) => value === null || isDateOnly(value), "Fecha inicial inválida"),
  proposed_valid_until: z.string().nullable().refine((value) => value === null || isDateOnly(value), "Fecha final inválida")
}).refine(
  ({ proposed_valid_from, proposed_valid_until }) =>
    !proposed_valid_from || !proposed_valid_until || proposed_valid_until >= proposed_valid_from,
  { path: ["proposed_valid_until"], message: "La fecha final debe ser igual o posterior a la inicial" }
);

const SALE_FEE_ORIGIN_CLASSES = ["imported", "local", "dealer_purchase", "excluded"] as const satisfies readonly SaleFeeOriginClass[];
const saleFeeOriginFormValue = z.enum(["", ...SALE_FEE_ORIGIN_CLASSES]);

export const createSaleFeePolicyDraftAction = withPermission("settings.fee_policies", async (formData: FormData, dealerId: string, userId: string) => {
  const dateValue = (name: string) => {
    const value = formData.get(name);
    return value === "" || value === null ? null : value;
  };
  const parsed = saleFeePolicyDraftSchema.safeParse({
    proposed_valid_from: dateValue("proposed_valid_from"),
    proposed_valid_until: dateValue("proposed_valid_until")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: vehicles, error: vehiclesError } = await supabase
    .from("vehicles")
    .select("source, status")
    .eq("dealer_id", dealerId);
  if (vehiclesError) return { error: vehiclesError.message };
  const observedSources = [...new Set((vehicles ?? []).map(({ source }) => source))].sort();
  if (observedSources.some((source) => !source.trim())) return { error: "Hay vehículos con un origen vacío; corrige su origen antes de crear el borrador." };

  const submittedSources = formData.getAll("origin_source");
  const submittedClasses = formData.getAll("origin_classification");
  if (submittedSources.length !== observedSources.length || submittedClasses.length !== observedSources.length) {
    return { error: "La lista de orígenes cambió; recarga Configuración e inténtalo de nuevo." };
  }
  const submittedRules = new Map<string, SaleFeeOriginClass | null>();
  for (let index = 0; index < submittedSources.length; index += 1) {
    const source = submittedSources[index];
    const classification = saleFeeOriginFormValue.safeParse(submittedClasses[index]);
    if (typeof source !== "string" || !classification.success || submittedRules.has(source)) {
      return { error: "La clasificación de orígenes no es válida." };
    }
    submittedRules.set(source, classification.data || null);
  }
  if (observedSources.some((source) => !submittedRules.has(source))) {
    return { error: "La lista de orígenes cambió; recarga Configuración e inténtalo de nuevo." };
  }

  const originRules = Object.fromEntries(observedSources.map((source) => [source, submittedRules.get(source) ?? null]));
  const sellableSources = new Set(
    (vehicles ?? [])
      .filter(({ status }) => isSellableVehicleStatus(status))
      .map(({ source }) => source)
  );
  const rules = {
    ...buildSaleFeePolicyDraftRules(observedSources),
    origin_rules: originRules,
    concept_origin_mapping: [...sellableSources].every((source) => originRules[source] !== null) ? "complete" : "incomplete"
  };

  const { data, error } = await createSupabaseAdminClient().rpc("create_dealer_sale_fee_policy_draft", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_policy_rules: rules,
    p_proposed_valid_from: parsed.data.proposed_valid_from,
    p_proposed_valid_until: parsed.data.proposed_valid_until
  });
  if (error) return { error: error.message };
  if (!data || typeof data !== "object" || Array.isArray(data) || typeof data.id !== "string" || typeof data.version !== "number") {
    return { error: "No se pudo confirmar el borrador guardado." };
  }

  await logAudit({
    action: "create",
    entity: "dealer_sale_fee_policy",
    entityId: data.id,
    meta: { version: data.version, status: "draft" },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  return { success: "Borrador guardado; no afecta las ventas." };
});

const saleFeePolicyActivationSchema = z.object({
  version_id: z.string().uuid("Versión inválida"),
  approver_name: z.string().trim().min(2, "Indica el nombre del profesional").max(160),
  approver_function: z.string().trim().min(2, "Indica la función del profesional").max(120),
  approval_date: z.string().refine(isDateOnly, "La fecha de aprobación no es válida"),
  evidence_reference: z.string().trim().min(1, "Indica la referencia del soporte").max(200)
});

export const activateSaleFeePolicyAction = withPermission("settings.fee_policies", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = saleFeePolicyActivationSchema.safeParse({
    version_id: formData.get("version_id"),
    approver_name: formData.get("approver_name"),
    approver_function: formData.get("approver_function"),
    approval_date: formData.get("approval_date"),
    evidence_reference: formData.get("evidence_reference")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de activación inválidos" };
  if (parsed.data.approval_date > todayInSantoDomingo()) return { error: "La fecha de aprobación no puede estar en el futuro." };

  const admin = createSupabaseAdminClient();
  const { data: version, error: versionError } = await admin
    .from("dealer_sale_fee_policy_versions")
    .select("id, version, status, rules")
    .eq("id", parsed.data.version_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (versionError) return { error: versionError.message };
  if (!version || version.status !== "draft") return { error: "Solo se puede activar un borrador de este concesionario." };

  const policyRules = version.rules as {
    schema_version?: unknown;
    concept_origin_mapping?: unknown;
    origin_rules?: unknown;
    rules?: { additional?: { currently_blocked?: unknown } };
  };
  if (policyRules?.schema_version !== 2) return { error: "Solo se pueden activar borradores de política v2." };
  if (
    policyRules.concept_origin_mapping !== "complete"
    || !policyRules.origin_rules
    || typeof policyRules.origin_rules !== "object"
    || (policyRules.rules?.additional?.currently_blocked !== true)
  ) {
    return { error: "Clasifica todos los orígenes vendibles y conserva los cargos adicionales bloqueados antes de activar." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: vehicles, error: vehiclesError } = await supabase
    .from("vehicles")
    .select("source, status")
    .eq("dealer_id", dealerId);
  if (vehiclesError) return { error: vehiclesError.message };
  const originRules = policyRules.origin_rules as Record<string, unknown>;
  const unclassifiedSource = [...new Set(
    (vehicles ?? [])
      .filter(({ status }) => isSellableVehicleStatus(status))
      .map(({ source }) => source)
  )].find((source) => {
    const classification = originRules[source];
    return typeof classification !== "string"
      || !SALE_FEE_ORIGIN_CLASSES.includes(classification as SaleFeeOriginClass);
  });
  if (unclassifiedSource !== undefined) {
    return { error: `Clasifica el origen vendible «${unclassifiedSource}» en un nuevo borrador antes de activar.` };
  }

  const file = formData.get("evidence_file");
  if (!(file instanceof File) || !(await isProfessionalApprovalPdf(file))) {
    return { error: "Adjunta el soporte profesional en PDF con cabecera válida (máximo 10 MB)." };
  }

  const evidenceFilePath = `${dealerId}/sale-fee-policy/${version.id}/${randomUUID()}.pdf`;
  const { error: uploadError } = await admin.storage.from("tax-documents").upload(evidenceFilePath, file, {
    contentType: "application/pdf",
    upsert: false
  });
  if (uploadError) return { error: `No se pudo guardar el soporte PDF: ${uploadError.message}` };

  const { data, error } = await admin.rpc("activate_dealer_sale_fee_policy", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_version_id: version.id,
    p_approver_name: parsed.data.approver_name,
    p_approver_function: parsed.data.approver_function,
    p_approval_date: parsed.data.approval_date,
    p_evidence_reference: parsed.data.evidence_reference,
    p_evidence_file_path: evidenceFilePath
  });
  if (error) {
    const { error: cleanupError } = await admin.storage.from("tax-documents").remove([evidenceFilePath]);
    if (cleanupError) {
      return { error: `La activación falló (${error.message}) y no se pudo limpiar el PDF cargado (${cleanupError.message}); no se confirmó la activación.` };
    }
    return { error: error.message };
  }
  if (!data || typeof data !== "object" || Array.isArray(data) || data.id !== version.id || data.status !== "active") {
    return { error: "La respuesta no confirmó la activación; revisa el estado de la versión antes de reintentar." };
  }

  await logAudit({
    action: "status_change",
    entity: "dealer_sale_fee_policy",
    entityId: version.id,
    meta: { version: version.version, status: "active", evidence: "declared" },
    dealerId,
    actorId: userId
  });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: `La versión ${version.version} quedó activa.` };
});

const financialEntitySchema = z.object({
  kind: z.enum(["financing", "bank"]),
  name: z.string().trim().min(2, "Nombre requerido").max(80, "Máximo 80 caracteres"),
  rnc: z.string().trim().max(30).optional()
});

function financialEntityError(message: string): string {
  return message.includes("dealer_financial_entities_name_idx")
    ? "Ya existe un registro con ese nombre."
    : message;
}

export const createFinancialEntityAction = withPermission("settings.financial_entities", async (formData: FormData, dealerId: string) => {
  const parsed = financialEntitySchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    rnc: formData.get("rnc") || undefined
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("dealer_financial_entities")
    .insert({
      dealer_id: dealerId,
      kind: parsed.data.kind,
      name: parsed.data.name,
      rnc: parsed.data.rnc?.trim() || null
    })
    .select("id")
    .single();
  if (error || !data) return { error: financialEntityError(error?.message ?? "No se pudo agregar") };

  await logAudit({ action: "create", entity: "dealer_financial_entity", entityId: data.id, dealerId, meta: parsed.data });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: "Registro agregado" };
});

export const renameFinancialEntityAction = withPermission("settings.financial_entities", async (formData: FormData, dealerId: string) => {
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const rnc = String(formData.get("rnc") ?? "").trim() || null;
  if (!id || name.length < 2 || name.length > 80) return { error: "Nombre inválido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("dealer_financial_entities")
    .update({ name, ...(formData.has("rnc") ? { rnc } : {}) })
    .eq("id", id)
    .eq("dealer_id", dealerId);
  if (error) return { error: financialEntityError(error.message) };

  await logAudit({ action: "update", entity: "dealer_financial_entity", entityId: id, dealerId, meta: { name } });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: "Registro actualizado" };
});

export const toggleFinancialEntityAction = withPermission("settings.financial_entities", async (formData: FormData, dealerId: string) => {
  const id = String(formData.get("id") ?? "");
  const isActive = String(formData.get("is_active")) === "true";
  if (!id) return { error: "Registro inválido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("dealer_financial_entities")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "dealer_financial_entity", entityId: id, dealerId, meta: { is_active: isActive } });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: isActive ? "Registro activado" : "Registro desactivado" };
});

export const deleteFinancialEntityAction = withPermission("settings.financial_entities", async (formData: FormData, dealerId: string) => {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Registro inválido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("dealer_financial_entities")
    .delete()
    .eq("id", id)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };

  await logAudit({ action: "delete", entity: "dealer_financial_entity", entityId: id, dealerId });
  revalidatePath("/settings");
  revalidatePath("/sales/new");
  return { success: "Registro eliminado" };
});

const SALE_DOCUMENT_MODALITIES = ["financing", "bank", "bank_cash", "bank_additional"] as const satisfies readonly SaleDocumentModality[];
const SALE_DOCUMENT_STAGES = ["before_confirm", "before_invoice", "before_delivery"] as const;
const SALE_DOCUMENT_POLICY_MANAGERS = ["owner", "admin", "manager"] as const;

async function canManageSaleDocumentPolicy(dealerId: string, userId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, dealer_id, is_active")
    .eq("id", userId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  return Boolean(
    profile?.is_active
    && profile.dealer_id === dealerId
    && (SALE_DOCUMENT_POLICY_MANAGERS as readonly string[]).includes(profile.role)
  );
}

export const createSaleDocumentPolicyDraftAction = withPermission("sales.document_policies", async (formData: FormData, dealerId: string, userId: string) => {
  if (!(await canManageSaleDocumentPolicy(dealerId, userId))) {
    return { error: "Solo gerencia activa del concesionario puede gestionar políticas documentales." };
  }
  const parsedModality = z.enum(SALE_DOCUMENT_MODALITIES).safeParse(formData.get("modality"));
  if (!parsedModality.success) return { error: "Modalidad documental inválida." };
  const modality = parsedModality.data;
  const approvedCodes = SALE_DOCUMENT_LITERAL_LISTS[modality].codes;
  const requirements: Array<{ stage: typeof SALE_DOCUMENT_STAGES[number]; document_code: string }> = [];
  const unique = new Set<string>();
  for (const value of formData.getAll("requirement")) {
    if (typeof value !== "string") return { error: "Requisitos documentales inválidos." };
    const separator = value.indexOf(":");
    const stage = value.slice(0, separator);
    const documentCode = value.slice(separator + 1);
    if (
      separator < 1
      || !(SALE_DOCUMENT_STAGES as readonly string[]).includes(stage)
      || !(approvedCodes as readonly string[]).includes(documentCode)
      || !(documentCode in SALE_DOCUMENT_LABELS)
      || unique.has(value)
    ) {
      return { error: "Solo se pueden configurar requisitos de la lista aprobada para esta modalidad." };
    }
    unique.add(value);
    requirements.push({ stage: stage as typeof SALE_DOCUMENT_STAGES[number], document_code: documentCode });
  }
  if (SALE_DOCUMENT_STAGES.some((stage) => !requirements.some((requirement) => requirement.stage === stage))) {
    return { error: "Configura al menos un requisito aprobado para cada etapa antes de guardar el borrador." };
  }

  const admin = createSupabaseAdminClient();
  const { data: latest, error: latestError } = await admin
    .from("sale_document_policies")
    .select("version")
    .eq("dealer_id", dealerId)
    .eq("modality", modality)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) return { error: latestError.message };
  const version = (latest?.version ?? 0) + 1;
  const { data: policy, error: insertError } = await admin
    .from("sale_document_policies")
    .insert({ dealer_id: dealerId, modality, version, status: "draft" })
    .select("id")
    .single();
  if (insertError || !policy) return { error: insertError?.message ?? "No se pudo crear el borrador." };

  const { error: requirementsError } = await admin
    .from("sale_document_policy_requirements")
    .insert(requirements.map((requirement) => ({ dealer_id: dealerId, policy_id: policy.id, ...requirement })));
  if (requirementsError) {
    await admin.from("sale_document_policies").delete().eq("id", policy.id).eq("dealer_id", dealerId).eq("status", "draft");
    return { error: requirementsError.message };
  }

  await logAudit({ action: "create", entity: "sale_document_policy", entityId: policy.id, meta: { modality, version, status: "draft" }, dealerId, actorId: userId });
  revalidatePath("/settings");
  revalidatePath("/sales");
  return { success: `Borrador documental ${modality} v${version} guardado; no afecta las ventas.` };
});

export const activateSaleDocumentPolicyAction = withPermission("sales.document_policies", async (formData: FormData, dealerId: string, userId: string) => {
  if (!(await canManageSaleDocumentPolicy(dealerId, userId))) {
    return { error: "Solo gerencia activa del concesionario puede gestionar políticas documentales." };
  }
  const parsed = z.object({
    policy_id: z.string().uuid("Versión de política inválida."),
    approver_function: z.string().trim().min(2, "Indica la función de gerencia.").max(120),
    evidence_reference: z.string().trim().min(1, "Indica la referencia de aprobación.").max(500)
  }).safeParse({
    policy_id: formData.get("policy_id"),
    approver_function: formData.get("approver_function"),
    evidence_reference: formData.get("evidence_reference")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de activación inválidos." };

  const admin = createSupabaseAdminClient();
  const { data: policy, error: policyError } = await admin
    .from("sale_document_policies")
    .select("id, modality, version, status")
    .eq("id", parsed.data.policy_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (policyError) return { error: policyError.message };
  if (!policy || (policy.status !== "draft" && policy.status !== "verified")) {
    return { error: "La política no pertenece a este concesionario o no está lista para activarse." };
  }

  if (policy.status === "draft") {
    const { data: approvedId, error: approvalError } = await admin.rpc("approve_sale_document_policy", {
      p_policy_id: policy.id,
      p_approver_profile_id: userId,
      p_approver_function: parsed.data.approver_function,
      p_evidence_reference: parsed.data.evidence_reference
    });
    if (approvalError) return { error: approvalError.message };
    if (approvedId !== policy.id) return { error: "La aprobación no confirmó esta política; no se activó." };
  }

  const { data: activatedId, error: activationError } = await admin.rpc("activate_sale_document_policy", {
    p_policy_id: policy.id,
    p_actor_profile_id: userId
  });
  if (activationError) return { error: activationError.message };
  if (activatedId !== policy.id) return { error: "La respuesta no confirmó la activación de esta política." };

  await logAudit({ action: "status_change", entity: "sale_document_policy", entityId: policy.id, meta: { modality: policy.modality, version: policy.version, status: "active" }, dealerId, actorId: userId });
  revalidatePath("/settings");
  revalidatePath("/sales");
  return { success: `La política ${policy.modality} v${policy.version} quedó activa.` };
});
