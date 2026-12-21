"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";
import { extractDocxText, extractDocxVariables, extractTemplateVariables } from "@/lib/document-template-studio";
import { loadGlobalTemplateCatalog } from "@/lib/global-template-catalog";

const VALID_REQUIRED_PHASES = new Set(["before_confirm", "before_invoice", "before_delivery", "post_delivery"]);
const VALID_FAMILIES = new Set([
  "contratos",
  "formularios",
  "cuadre_cierre",
  "recepcion_entrega",
  "declaraciones_reconocimientos",
  "garantia_vehiculo",
  "pagares",
  "autorizaciones_poderes",
  "cartas_solicitudes",
  "recuperacion"
]);
const VALID_FULFILLMENT = new Set(["generable", "pending_content", "external_evidence"]);

function isIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseListInput(value: FormDataEntryValue | null): string[] {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

async function checkIsSuperadmin(): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("is_superadmin");
  return Boolean(data);
}

async function ensureDealerOverrideTemplate(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  globalTpl: {
    id: string;
    code: string;
    name: string;
    document_type: string;
    family: string;
    parent_code: string | null;
    variant_code: string | null;
    process_code: string;
    fulfillment_mode: string;
  },
  dealerId: string,
  userId: string
): Promise<{ id: string } | { error: string }> {
  const { data: existing } = await admin
    .from("document_templates")
    .select("id, status")
    .eq("dealer_id", dealerId)
    .eq("scope", "dealer")
    .eq("code", globalTpl.code)
    .maybeSingle();

  if (existing) {
    if (existing.status === "retired") {
      await admin
        .from("document_templates")
        .update({ status: "draft" })
        .eq("id", existing.id)
        .eq("dealer_id", dealerId);
    }
    return { id: existing.id };
  }

  const { data: created, error } = await admin
    .from("document_templates")
    .insert({
      dealer_id: dealerId,
      scope: "dealer",
      code: globalTpl.code,
      name: globalTpl.name,
      document_type: globalTpl.document_type,
      family: globalTpl.family,
      parent_code: globalTpl.parent_code,
      variant_code: globalTpl.variant_code,
      process_code: globalTpl.process_code,
      fulfillment_mode: globalTpl.fulfillment_mode,
      status: "draft",
      created_by: userId
    })
    .select("id")
    .single();

  if (error || !created) {
    return { error: error?.message ?? "No se pudo crear la copia local para tu concesionario" };
  }
  return { id: created.id };
}

export const createDocumentTemplateAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const documentType = String(formData.get("document_type") ?? "").trim();
  const familyRaw = String(formData.get("family") ?? "contratos").trim();
  const family = VALID_FAMILIES.has(familyRaw) ? familyRaw : "contratos";
  const parentCode = String(formData.get("parent_code") ?? "").trim() || null;
  const variantCode = String(formData.get("variant_code") ?? "").trim() || null;
  const processCode = String(formData.get("process_code") ?? "formalizacion_venta").trim();
  const fulfillmentRaw = String(formData.get("fulfillment_mode") ?? "generable").trim();
  const fulfillmentMode = VALID_FULFILLMENT.has(fulfillmentRaw) ? fulfillmentRaw : "generable";
  const requestedScope = String(formData.get("scope") ?? "dealer").trim();

  if (!code) return { error: "Código requerido" };
  if (!name) return { error: "Nombre requerido" };
  if (!documentType) return { error: "Tipo de documento requerido" };

  const isSuperadmin = await checkIsSuperadmin();
  if (requestedScope === "global" && !isSuperadmin) {
    return { error: "Solo el SuperAdmin puede crear plantillas en el catálogo global." };
  }
  const scope = requestedScope === "global" ? "global" : "dealer";

  const { data, error } = await createSupabaseAdminClient()
    .from("document_templates")
    .insert({
      dealer_id: scope === "global" ? null : dealerId,
      scope,
      code,
      name,
      document_type: documentType,
      family,
      parent_code: parentCode,
      variant_code: variantCode,
      process_code: processCode,
      fulfillment_mode: fulfillmentMode,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "document_template", entityId: data.id, meta: { code, scope, family }, dealerId });
  revalidatePath("/settings/documents");
  return { success: scope === "global" ? "Plantilla global creada" : "Plantilla creada" };
});

export const uploadDocumentTemplateVersionAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const templateId = String(formData.get("template_id") ?? "");
  const file = formData.get("file") as File | null;
  const changeNote = String(formData.get("change_note") ?? "").trim() || null;
  const custodian = String(formData.get("custodian") ?? "").trim() || null;
  const modality = String(formData.get("modality") ?? "").trim() || null;
  const requiredPhaseRaw = String(formData.get("required_phase") ?? "").trim();
  const requiredPhase = requiredPhaseRaw || null;
  const approvalEvidence = String(formData.get("approval_evidence") ?? "").trim() || null;
  const signers = parseListInput(formData.get("signers"));
  const annexes = parseListInput(formData.get("annexes"));
  const manualVariables = parseListInput(formData.get("variables"));
  if (!templateId) return { error: "Plantilla no encontrada" };
  if (!file || file.size === 0) return { error: "Debe seleccionar un archivo" };
  if (requiredPhase && !VALID_REQUIRED_PHASES.has(requiredPhase)) {
    return { error: "Fase requerida inválida" };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const normalizedType =
    file.type === "text/markdown" || (!file.type && /\.md$/i.test(file.name))
      ? "text/plain"
      : file.type;
  const validationError = validateDocumentFile({ name: file.name, type: normalizedType, size: file.size, bytes: bytes.slice(0, 12) });
  if (validationError) return { error: validationError };

  let requiredVariables = manualVariables;
  if (requiredVariables.length === 0) {
    if (file.type === "text/plain" || file.type === "text/markdown" || /\.(md|txt)$/i.test(file.name)) {
      requiredVariables = extractTemplateVariables(Buffer.from(bytes).toString("utf8"));
    } else if (
      file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      || /\.docx$/i.test(file.name)
    ) {
      requiredVariables = extractDocxVariables(bytes);
    }
  }

  const admin = createSupabaseAdminClient();
  const { data: template } = await admin
    .from("document_templates")
    .select("id, scope, dealer_id, code, name, document_type, family, parent_code, variant_code, process_code, fulfillment_mode")
    .eq("id", templateId)
    .maybeSingle();
  if (!template) return { error: "Plantilla no encontrada" };

  const isSuperadmin = template.scope === "global" ? await checkIsSuperadmin() : false;
  let targetTemplateId = template.id;
  let targetIsGlobal = template.scope === "global" && isSuperadmin;

  if (template.scope === "global" && !isSuperadmin) {
    const ensured = await ensureDealerOverrideTemplate(admin, template, dealerId, userId);
    if ("error" in ensured) return { error: ensured.error };
    targetTemplateId = ensured.id;
    targetIsGlobal = false;
  } else if (template.scope !== "global" && template.dealer_id !== dealerId) {
    return { error: "Plantilla no encontrada" };
  }

  let latestQuery = admin
    .from("document_template_versions")
    .select("version_no")
    .eq("template_id", targetTemplateId)
    .order("version_no", { ascending: false })
    .limit(1);
  latestQuery = targetIsGlobal ? latestQuery.is("dealer_id", null) : latestQuery.eq("dealer_id", dealerId);
  const { data: latest } = await latestQuery.maybeSingle();

  const versionNo = (latest?.version_no ?? 0) + 1;
  const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const prefix = targetIsGlobal ? "global" : dealerId;
  const storagePath = `${prefix}/templates/${targetTemplateId}/v${versionNo}-${cleanFileName}`;
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, file, { contentType: normalizedType, upsert: false });
  if (uploadError) return { error: `Error al subir archivo: ${uploadError.message}` };

  const { data, error } = await admin
    .from("document_template_versions")
    .insert({
      dealer_id: targetIsGlobal ? null : dealerId,
      template_id: targetTemplateId,
      version_no: versionNo,
      file_path: storagePath,
      file_name: file.name,
      mime: normalizedType,
      size: file.size,
      sha256,
      variables: requiredVariables.length > 0 ? { required: requiredVariables } : {},
      custodian,
      modality,
      required_phase: requiredPhase,
      signers,
      annexes,
      approval_evidence: approvalEvidence,
      change_note: changeNote,
      created_by: userId
    })
    .select("id")
    .single();

  if (error || !data) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo registrar la versión" };
  }

  await logAudit({
    action: "create",
    entity: "document_template_version",
    entityId: data.id,
    meta: { template_id: templateId, version_no: versionNo, sha256, scope: template.scope },
    dealerId
  });
  revalidatePath("/settings/documents");
  revalidatePath(`/settings/documents/${templateId}/edit`);
  return { success: `Versión v${versionNo} cargada en borrador` };
});

export const approveDocumentTemplateVersionAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const versionId = String(formData.get("version_id") ?? "");
  const effectiveFrom = String(formData.get("effective_from") ?? "");
  if (!versionId) return { error: "Versión no encontrada" };
  if (!isIsoDate(effectiveFrom)) return { error: "Fecha de vigencia inválida" };

  const admin = createSupabaseAdminClient();
  const { data: version } = await admin
    .from("document_template_versions")
    .select("id, dealer_id, template_id")
    .eq("id", versionId)
    .maybeSingle();
  if (!version) return { error: "Versión no encontrada" };

  if (version.dealer_id === null) {
    const isSuperadmin = await checkIsSuperadmin();
    if (!isSuperadmin) return { error: "Solo el SuperAdmin puede aprobar versiones globales." };
    const { error } = await admin.rpc("admin_approve_global_template_version", {
      p_version_id: versionId,
      p_actor_id: userId,
      p_effective_from: effectiveFrom
    });
    if (error) return { error: error.message };
  } else {
    if (version.dealer_id !== dealerId) return { error: "Versión no encontrada" };
    const { error } = await admin.rpc("approve_document_template_version", {
      p_version_id: versionId,
      p_dealer_id: dealerId,
      p_actor_id: userId,
      p_effective_from: effectiveFrom
    });
    if (error) return { error: error.message };
  }

  await logAudit({ action: "update", entity: "document_template_version", entityId: versionId, meta: { to: "approved", effective_from: effectiveFrom }, dealerId });
  revalidatePath("/settings/documents");
  revalidatePath(`/settings/documents/${version.template_id}/edit`);
  return { success: "Versión aprobada y vigente" };
});

/** Carga y aprueba el catálogo base de plantillas globales (solo SuperAdmin; se puede repetir). */
export const loadGlobalTemplateCatalogAction = withPermission("settings.document_templates", async (_formData: FormData, dealerId: string, userId: string) => {
  const isSuperadmin = await checkIsSuperadmin();
  if (!isSuperadmin) return { error: "Solo el SuperAdmin puede cargar el catálogo global." };

  const effectiveFrom = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santo_Domingo" });
  const result = await loadGlobalTemplateCatalog({ admin: createSupabaseAdminClient(), actorId: userId, effectiveFrom });

  await logAudit({
    action: "create",
    entity: "document_template_catalog",
    meta: {
      templatesCreated: result.templatesCreated,
      templatesUpdated: result.templatesUpdated,
      versionsApproved: result.versionsApproved,
      alreadyApproved: result.alreadyApproved,
      errors: result.errors.length
    },
    dealerId
  });
  revalidatePath("/settings/documents");

  const skippedNote =
    result.skippedManualDrafts.length > 0
      ? ` ${result.skippedManualDrafts.length} tienen un borrador subido a mano y no se tocaron (${result.skippedManualDrafts.slice(0, 3).join(", ")}${result.skippedManualDrafts.length > 3 ? "…" : ""}): apruébalo o retíralo y vuelve a cargar.`
      : "";
  if (result.errors.length > 0) {
    const detail = result.errors.slice(0, 3).map((item) => `${item.code}: ${item.message}`).join("; ");
    return { error: `Se cargaron ${result.versionsApproved} plantillas, pero ${result.errors.length} fallaron (${detail}). Vuelve a intentar para completar las que faltan.${skippedNote}` };
  }
  return {
    success: `Catálogo cargado: ${result.templatesCreated} plantillas nuevas, ${result.templatesUpdated} actualizadas y ${result.versionsApproved} versiones aprobadas.${result.alreadyApproved > 0 ? ` ${result.alreadyApproved} ya estaban aprobadas y no se tocaron.` : ""}${skippedNote}`
  };
});

export const retireGlobalTemplateVersionAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const versionId = String(formData.get("version_id") ?? "").trim();
  if (!versionId) return { error: "Versión no encontrada" };
  const isSuperadmin = await checkIsSuperadmin();
  if (!isSuperadmin) return { error: "Solo el SuperAdmin puede retirar versiones globales." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("admin_retire_global_template_version", {
    p_version_id: versionId,
    p_actor_id: userId
  });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "document_template_version", entityId: versionId, meta: { to: "retired", scope: "global" }, dealerId });
  revalidatePath("/settings/documents");
  return { success: "Versión global retirada" };
});

export const updateDocumentTemplateAssignmentAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string) => {
  const templateId = String(formData.get("template_id") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const documentType = String(formData.get("document_type") ?? "").trim();
  const familyRaw = String(formData.get("family") ?? "").trim();
  const processCode = String(formData.get("process_code") ?? "").trim();
  if (!templateId) return { error: "Plantilla no encontrada" };
  if (!code || !name || !documentType) return { error: "Código, nombre y tipo son requeridos" };

  const admin = createSupabaseAdminClient();
  const { data: template } = await admin
    .from("document_templates")
    .select("id, status, scope, dealer_id")
    .eq("id", templateId)
    .maybeSingle();
  if (!template) return { error: "Plantilla no encontrada" };

  if (template.scope === "global") {
    const isSuperadmin = await checkIsSuperadmin();
    if (!isSuperadmin) return { error: "Solo el SuperAdmin puede modificar plantillas globales." };
  } else if (template.dealer_id !== dealerId) {
    return { error: "Plantilla no encontrada" };
  }

  if (template.status !== "draft") {
    return { error: "Solo se puede reasignar una plantilla mientras está en borrador." };
  }

  const updatePayload: Record<string, string> = { code, name, document_type: documentType };
  if (VALID_FAMILIES.has(familyRaw)) updatePayload.family = familyRaw;
  if (processCode) updatePayload.process_code = processCode;

  const { error } = await admin
    .from("document_templates")
    .update(updatePayload)
    .eq("id", templateId);
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "document_template", entityId: templateId, meta: updatePayload, dealerId });
  revalidatePath("/settings/documents");
  return { success: "Asignación de plantilla actualizada" };
});

export const saveDocumentTemplateDraftFromEditorAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const templateId = String(formData.get("template_id") ?? "").trim();
  const content = String(formData.get("content") ?? "");
  const changeNote = String(formData.get("change_note") ?? "").trim() || "Edición desde estudio inteligente";
  const custodian = String(formData.get("custodian") ?? "").trim() || null;
  const modality = String(formData.get("modality") ?? "").trim() || null;
  const requiredPhaseRaw = String(formData.get("required_phase") ?? "").trim();
  const requiredPhase = requiredPhaseRaw || null;
  const approvalEvidence = String(formData.get("approval_evidence") ?? "").trim() || null;
  const signers = parseListInput(formData.get("signers"));
  const annexes = parseListInput(formData.get("annexes"));
  const manualVariables = parseListInput(formData.get("variables"));
  if (!templateId) return { error: "Plantilla no encontrada" };
  if (!content.trim()) return { error: "El contenido de la plantilla no puede estar vacío" };
  if (requiredPhase && !VALID_REQUIRED_PHASES.has(requiredPhase)) return { error: "Fase requerida inválida" };

  const admin = createSupabaseAdminClient();
  const { data: template } = await admin
    .from("document_templates")
    .select("id, code, name, document_type, family, parent_code, variant_code, process_code, fulfillment_mode, scope, dealer_id")
    .eq("id", templateId)
    .maybeSingle();
  if (!template) return { error: "Plantilla no encontrada" };

  const isSuperadmin = template.scope === "global" ? await checkIsSuperadmin() : false;
  let targetTemplateId = template.id;
  let targetIsGlobal = template.scope === "global" && isSuperadmin;
  let createdLocalFromGlobal = false;

  if (template.scope === "global" && !isSuperadmin) {
    const ensured = await ensureDealerOverrideTemplate(admin, template, dealerId, userId);
    if ("error" in ensured) return { error: ensured.error };
    targetTemplateId = ensured.id;
    targetIsGlobal = false;
    createdLocalFromGlobal = true;
  } else if (template.scope !== "global" && template.dealer_id !== dealerId) {
    return { error: "Plantilla no encontrada" };
  }

  let latestQuery = admin
    .from("document_template_versions")
    .select("version_no")
    .eq("template_id", targetTemplateId)
    .order("version_no", { ascending: false })
    .limit(1);
  latestQuery = targetIsGlobal ? latestQuery.is("dealer_id", null) : latestQuery.eq("dealer_id", dealerId);
  const { data: latest } = await latestQuery.maybeSingle();

  const versionNo = (latest?.version_no ?? 0) + 1;
  const bytes = Buffer.from(content, "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const fileName = `${template.code}-v${versionNo}.md`;
  const prefix = targetIsGlobal ? "global" : dealerId;
  const storagePath = `${prefix}/templates/${targetTemplateId}/v${versionNo}-${fileName}`;

  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, bytes, { contentType: "text/plain", upsert: false });
  if (uploadError) return { error: `Error al guardar archivo: ${uploadError.message}` };

  const detected = extractTemplateVariables(content);
  const requiredVariables = manualVariables.length > 0 ? manualVariables : detected;

  const { data, error } = await admin
    .from("document_template_versions")
    .insert({
      dealer_id: targetIsGlobal ? null : dealerId,
      template_id: targetTemplateId,
      version_no: versionNo,
      file_path: storagePath,
      file_name: fileName,
      mime: "text/plain",
      size: bytes.length,
      sha256,
      variables: requiredVariables.length > 0 ? { required: requiredVariables } : {},
      custodian,
      modality,
      required_phase: requiredPhase,
      signers,
      annexes,
      approval_evidence: approvalEvidence,
      change_note: changeNote,
      created_by: userId
    })
    .select("id")
    .single();
  if (error || !data) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo guardar la versión" };
  }

  await logAudit({
    action: "create",
    entity: "document_template_version",
    entityId: data.id,
    meta: { template_id: targetTemplateId, version_no: versionNo, sha256, source: "studio_editor", scope: targetIsGlobal ? "global" : "dealer" },
    dealerId
  });
  revalidatePath("/settings/documents");
  revalidatePath(`/settings/documents/${targetTemplateId}/edit`);
  if (createdLocalFromGlobal) {
    redirect(`/settings/documents/${targetTemplateId}/edit`);
  }
  return { success: `Versión v${versionNo} guardada desde el editor (${requiredVariables.length} variables)` };
});

export const getTemplateVersionContentAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string) => {
  const versionId = String(formData.get("version_id") ?? "").trim();
  if (!versionId) return { error: "Versión no encontrada" };

  const admin = createSupabaseAdminClient();
  const { data: version } = await admin
    .from("document_template_versions")
    .select("dealer_id, file_path, file_name, mime")
    .eq("id", versionId)
    .maybeSingle();
  if (!version) return { error: "Versión no encontrada" };
  if (version.dealer_id !== null && version.dealer_id !== dealerId) {
    return { error: "Versión no encontrada" };
  }

  const isDocx =
    version.mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    /\.docx$/i.test(version.file_name);
  const isText = version.mime === "text/markdown" || version.mime === "text/plain" || /\.(md|txt)$/i.test(version.file_name);
  if (!isText && !isDocx) {
    return { error: "Solo se pueden abrir en el editor versiones .md, .txt o .docx." };
  }

  const { data: blob, error } = await admin.storage.from("documents").download(version.file_path);
  if (error || !blob) return { error: error?.message ?? "No se pudo descargar el contenido" };
  const text = isDocx ? extractDocxText(new Uint8Array(await blob.arrayBuffer())) : await blob.text();
  return { success: "Contenido cargado", content: text };
});

export const customizeGlobalTemplateForDealerAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string, userId: string) => {
  const globalTemplateId = String(formData.get("template_id") ?? "").trim();
  if (!globalTemplateId) return { error: "Plantilla global no encontrada" };

  const admin = createSupabaseAdminClient();
  const { data: globalTpl } = await admin
    .from("document_templates")
    .select("id, scope, code, name, document_type, family, parent_code, variant_code, process_code, fulfillment_mode")
    .eq("id", globalTemplateId)
    .eq("scope", "global")
    .maybeSingle();
  if (!globalTpl) return { error: "Plantilla global no encontrada" };
  if (globalTpl.fulfillment_mode === "pending_content") {
    return { error: "Esta plantilla está pendiente de formato fuente oficial." };
  }

  const { data: existingLocal } = await admin
    .from("document_templates")
    .select("id, status")
    .eq("dealer_id", dealerId)
    .eq("scope", "dealer")
    .eq("code", globalTpl.code)
    .maybeSingle();

  if (existingLocal) {
    if (existingLocal.status === "retired") {
      await admin
        .from("document_templates")
        .update({ status: "draft" })
        .eq("id", existingLocal.id)
        .eq("dealer_id", dealerId);
      revalidatePath("/settings/documents");
    }
    redirect(`/settings/documents/${existingLocal.id}/edit`);
  }

  const { data: globalVersion } = await admin
    .from("document_template_versions")
    .select("file_path, file_name, mime, variables, custodian, modality, required_phase, signers, annexes")
    .eq("template_id", globalTpl.id)
    .is("dealer_id", null)
    .order("status", { ascending: true })
    .order("version_no", { ascending: false })
    .limit(1)
    .maybeSingle();

  let initialContent = `# ${globalTpl.name}\n\nCliente: {{customer_name}} ({{customer_document}})\nVehículo: {{vehicle_make}} {{vehicle_model}} · VIN: {{vehicle_vin}}\nPrecio: {{sale_currency}} {{sale_price}}\nTotal: {{sale_currency}} {{total_amount}}\n`;
  if (globalVersion?.file_path) {
    const { data: blob } = await admin.storage.from("documents").download(globalVersion.file_path);
    if (blob) {
      const isDocx =
        globalVersion.mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        /\.docx$/i.test(globalVersion.file_name);
      const extracted = isDocx ? extractDocxText(new Uint8Array(await blob.arrayBuffer())) : await blob.text();
      if (extracted.trim()) initialContent = extracted;
    }
  }

  const { data: newLocal, error: insertError } = await admin
    .from("document_templates")
    .insert({
      dealer_id: dealerId,
      scope: "dealer",
      code: globalTpl.code,
      name: globalTpl.name,
      document_type: globalTpl.document_type,
      family: globalTpl.family,
      parent_code: globalTpl.parent_code,
      variant_code: globalTpl.variant_code,
      process_code: globalTpl.process_code,
      fulfillment_mode: globalTpl.fulfillment_mode,
      status: "draft",
      created_by: userId
    })
    .select("id")
    .single();
  if (insertError || !newLocal) {
    return { error: insertError?.message ?? "No se pudo crear la personalización local" };
  }

  const bytes = Buffer.from(initialContent, "utf8");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const fileName = `${globalTpl.code}-v1.md`;
  const storagePath = `${dealerId}/templates/${newLocal.id}/v1-${fileName}`;

  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, bytes, { contentType: "text/plain", upsert: false });
  if (uploadError) {
    return { error: `Error al copiar archivo: ${uploadError.message}` };
  }

  const detectedVars = extractTemplateVariables(initialContent);
  const { error: verError } = await admin.from("document_template_versions").insert({
    dealer_id: dealerId,
    template_id: newLocal.id,
    version_no: 1,
    status: "draft",
    file_path: storagePath,
    file_name: fileName,
    mime: "text/plain",
    size: bytes.length,
    sha256,
    variables: detectedVars.length > 0 ? { required: detectedVars } : {},
    custodian: globalVersion?.custodian ?? "Administración / Ventas",
    modality: globalVersion?.modality ?? "all",
    required_phase: globalVersion?.required_phase ?? "before_invoice",
    signers: globalVersion?.signers ?? ["Comprador", "Vendedor"],
    annexes: globalVersion?.annexes ?? [],
    change_note: "Copia inicial desde plantilla global del sistema",
    created_by: userId
  });
  if (verError) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: verError.message };
  }

  await logAudit({
    action: "create",
    entity: "document_template",
    entityId: newLocal.id,
    meta: { code: globalTpl.code, scope: "dealer", customized_from_global: globalTpl.id },
    dealerId
  });
  revalidatePath("/settings/documents");
  redirect(`/settings/documents/${newLocal.id}/edit`);
});

export const retireDealerTemplateOverrideAction = withPermission("settings.document_templates", async (formData: FormData, dealerId: string) => {
  const templateId = String(formData.get("template_id") ?? "").trim();
  if (!templateId) return { error: "Plantilla no encontrada" };

  const admin = createSupabaseAdminClient();
  const { data: localTpl } = await admin
    .from("document_templates")
    .select("id, code, scope, dealer_id")
    .eq("id", templateId)
    .eq("dealer_id", dealerId)
    .eq("scope", "dealer")
    .maybeSingle();
  if (!localTpl) return { error: "Personalización no encontrada" };

  const { error } = await admin
    .from("document_templates")
    .update({ status: "retired" })
    .eq("id", templateId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "document_template",
    entityId: templateId,
    meta: { code: localTpl.code, status: "retired", reverted_to_global: true },
    dealerId
  });
  revalidatePath("/settings/documents");
  return { success: "Plantilla restaurada al formato global del sistema" };
});
