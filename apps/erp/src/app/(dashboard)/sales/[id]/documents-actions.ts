"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";
import { EXTERNAL_EVIDENCES_CATALOG } from "@/lib/document-process-rules";
import {
  resolveEffectiveDocumentDefinition,
  syncOrderDocumentStaleness
} from "@/lib/sale-document-compliance";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

const EVIDENCE_CODES = new Set(EXTERNAL_EVIDENCES_CATALOG.map((e) => e.code));

export const uploadSaleDocumentAction = withPermission("sales.documents", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };
  const saleDocumentCode = String(formData.get("sale_document_code") ?? "").trim();
  if (!saleDocumentCode) {
    return { error: "Selecciona un tipo de documento o evidencia válido." };
  }

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "Debe seleccionar un archivo para subir" };

  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("sale_orders")
    .select("id")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) return { error: "Orden no encontrada" };

  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const validationError = validateDocumentFile({ name: file.name, type: file.type, size: file.size, bytes: head });
  if (validationError) return { error: validationError };

  const admin = createSupabaseAdminClient();
  const effectiveDef = await resolveEffectiveDocumentDefinition(admin, dealerId, saleDocumentCode);
  if (!effectiveDef && !Object.prototype.hasOwnProperty.call(SALE_DOCUMENT_LABELS, saleDocumentCode)) {
    return { error: "Selecciona un tipo de documento o evidencia válido." };
  }

  const isExternalEvidence =
    effectiveDef?.fulfillmentMode === "external_evidence" ||
    EVIDENCE_CODES.has(saleDocumentCode) ||
    formData.get("is_external_evidence") === "1";
  const isSignedCopy = !isExternalEvidence && formData.get("is_signed_copy") !== "0";
  const requiresArtifactLink = Boolean(
    effectiveDef &&
      effectiveDef.fulfillmentMode === "generable" &&
      effectiveDef.requiresSignature &&
      isSignedCopy &&
      !isExternalEvidence
  );
  const rawArtifactId = String(formData.get("artifact_id") ?? "").trim() || null;

  if (requiresArtifactLink && !rawArtifactId) {
    return { error: "Debes seleccionar la emisión generada que corresponde a esta copia firmada." };
  }

  if (rawArtifactId) {
    const { data: selectedArtifact } = await admin
      .from("sale_document_artifacts")
      .select("id")
      .eq("id", rawArtifactId)
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", orderId)
      .eq("document_code", saleDocumentCode)
      .maybeSingle();
    if (!selectedArtifact) {
      return { error: "La emisión seleccionada no pertenece a este dealer, orden o documento." };
    }

    const { data: latestArtifact } = await admin
      .from("sale_document_artifacts")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", orderId)
      .eq("document_code", saleDocumentCode)
      .order("version_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latestArtifact && latestArtifact.id !== rawArtifactId) {
      return { error: "Solo puedes vincular la copia firmada a la emisión más reciente." };
    }
  }

  await syncOrderDocumentStaleness(admin, orderId, dealerId);

  const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${dealerId}/orders/${orderId}/${Date.now()}-${cleanFileName}`;
  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: `Error al subir archivo: ${uploadError.message}` };

  const title = String(formData.get("title") ?? "").trim() || file.name;
  const evidenceEntityType = String(formData.get("evidence_entity_type") ?? "").trim() || (isExternalEvidence ? "sale_order" : null);
  const evidenceEntityId = String(formData.get("evidence_entity_id") ?? "").trim() || (isExternalEvidence ? orderId : null);

  const { data: docId, error } = await admin.rpc("register_sale_document_upload", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_sale_order_id: orderId,
    p_sale_document_code: saleDocumentCode,
    p_name: title,
    p_category: isExternalEvidence ? "evidencia" : "venta",
    p_file_path: storagePath,
    p_mime: file.type,
    p_size: file.size,
    p_artifact_id: rawArtifactId,
    p_is_signed_copy: isSignedCopy,
    p_is_external_evidence: isExternalEvidence,
    p_evidence_entity_type: evidenceEntityType,
    p_evidence_entity_id: evidenceEntityId,
    p_requires_artifact_link: requiresArtifactLink
  });

  if (error || !docId) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo registrar el documento." };
  }

  await logAudit({
    action: "create",
    entity: isExternalEvidence ? "sale_external_evidence" : "sale_document",
    entityId: docId,
    meta: { order_id: orderId, document_code: saleDocumentCode, artifact_id: rawArtifactId },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: isExternalEvidence ? "Evidencia adjuntada (pendiente de revisión)" : "Copia cargada (pendiente de revisión)" };
});

export const reviewSaleDocumentAction = withPermission("sales.review_documents", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "").trim();
  const submittedDocumentCode = String(formData.get("document_code") ?? "").trim();
  const documentId = String(formData.get("document_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const reviewNotes = String(formData.get("review_notes") ?? "").trim();

  if (!orderId || !documentId) return { error: "Faltan datos del documento a revisar." };
  if (decision !== "accepted" && decision !== "rejected") return { error: "Decisión de revisión inválida." };
  if (decision === "rejected" && reviewNotes.length < 3) {
    return { error: "Indica el motivo del rechazo (mínimo 3 caracteres)." };
  }

  const admin = createSupabaseAdminClient();
  const { data: doc, error: docLookupError } = await admin
    .from("documents")
    .select("id, sale_order_id, sale_document_code, review_status, artifact_id")
    .eq("id", documentId)
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId)
    .maybeSingle();
  if (docLookupError) return { error: docLookupError.message };
  if (!doc) return { error: "Documento no encontrado." };

  const effectiveCode = doc.sale_document_code?.trim() ?? "";
  if (!effectiveCode) {
    return { error: "El adjunto no tiene un código documental válido." };
  }
  if (submittedDocumentCode && submittedDocumentCode !== effectiveCode) {
    return { error: "El código documental enviado no coincide con el adjunto." };
  }
  if (doc.review_status !== "pending_review") {
    return { error: "Este documento ya fue revisado o sustituido y no admite nueva revisión." };
  }

  const effectiveDef = await resolveEffectiveDocumentDefinition(admin, dealerId, effectiveCode);
  const requiresArtifactLink = Boolean(
    effectiveDef && effectiveDef.fulfillmentMode === "generable" && effectiveDef.requiresSignature
  );

  if (decision === "accepted") {
    await syncOrderDocumentStaleness(admin, orderId, dealerId);
  }

  const { error: reviewError } = await admin.rpc("review_sale_document", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_sale_order_id: orderId,
    p_document_id: documentId,
    p_expected_document_code: submittedDocumentCode || null,
    p_decision: decision,
    p_review_notes: reviewNotes || null,
    p_requires_artifact_link: requiresArtifactLink
  });
  if (reviewError) return { error: reviewError.message };

  await logAudit({
    action: "update",
    entity: "sale_document",
    entityId: documentId,
    meta: { order_id: orderId, document_code: effectiveCode, decision, review_notes: reviewNotes || null },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: decision === "accepted" ? "Documento revisado y aceptado" : "Documento marcado como rechazado" };
});

export const updateSaleOperationContextAction = withPermission("sales.edit_context", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };

  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("sale_orders")
    .select("id, operation_context")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) return { error: "Orden no encontrada" };

  const prev = ((order.operation_context ?? {}) as Record<string, unknown>) || {};
  const nextContext: Record<string, unknown> = {
    ...prev,
    process: formData.get("process") === "recovery" ? "recovery" : "sale",
    has_discount: formData.get("has_discount") === "1",
    has_bank_check_or_commission: formData.get("has_bank_check_or_commission") === "1",
    has_pending_registration: formData.get("has_pending_registration") === "1",
    credit_approved: formData.get("credit_approved") === "1"
  };

  const warrantyDays = String(formData.get("warranty_days") ?? "").trim();
  const warrantyMonths = String(formData.get("warranty_months") ?? "").trim();
  const warrantyMileage = String(formData.get("warranty_mileage") ?? "").trim();
  const warrantyCoverage = String(formData.get("warranty_coverage") ?? "").trim();
  const graceDays = String(formData.get("default_grace_days") ?? "").trim();

  if (warrantyDays) nextContext.warranty_days = Number(warrantyDays);
  if (warrantyMonths) nextContext.warranty_months = Number(warrantyMonths);
  if (warrantyMileage) nextContext.warranty_mileage = Number(warrantyMileage);
  if (warrantyCoverage) nextContext.warranty_coverage = warrantyCoverage;
  if (graceDays) nextContext.default_grace_days = Number(graceDays);

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("sale_orders")
    .update({ operation_context: nextContext as never })
    .eq("id", orderId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "sale_order_context",
    entityId: orderId,
    meta: nextContext as never,
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: "Contexto operativo guardado" };
});
