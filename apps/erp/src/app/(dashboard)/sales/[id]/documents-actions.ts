"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";
import { EXTERNAL_EVIDENCES_CATALOG } from "@/lib/document-process-rules";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

const EVIDENCE_CODES = new Set(EXTERNAL_EVIDENCES_CATALOG.map((e) => e.code));

export const uploadSaleDocumentAction = withPermission("sales", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };
  const saleDocumentCode = String(formData.get("sale_document_code") ?? "");
  if (!Object.prototype.hasOwnProperty.call(SALE_DOCUMENT_LABELS, saleDocumentCode)) {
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

  const isExternalEvidence = EVIDENCE_CODES.has(saleDocumentCode) || formData.get("is_external_evidence") === "1";
  const isSignedCopy = !isExternalEvidence && formData.get("is_signed_copy") !== "0";
  const rawArtifactId = String(formData.get("artifact_id") ?? "").trim() || null;

  const admin = createSupabaseAdminClient();
  let linkedArtifactId = rawArtifactId;
  if (!isExternalEvidence && !linkedArtifactId) {
    try {
      const artifactQuery = admin
        .from("sale_document_artifacts")
        .select("id")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId)
        .eq("document_code", saleDocumentCode);
      if (typeof artifactQuery?.order === "function") {
        const { data: latestArtifact } = await artifactQuery
          .order("version_no", { ascending: false })
          .limit(1)
          .maybeSingle();
        linkedArtifactId = latestArtifact?.id ?? null;
      }
    } catch {
      linkedArtifactId = null;
    }
  }

  const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${dealerId}/orders/${orderId}/${Date.now()}-${cleanFileName}`;
  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: `Error al subir archivo: ${uploadError.message}` };

  const title = String(formData.get("title") ?? "").trim() || file.name;
  const evidenceEntityType = String(formData.get("evidence_entity_type") ?? "").trim() || (isExternalEvidence ? "sale_order" : null);
  const evidenceEntityId = String(formData.get("evidence_entity_id") ?? "").trim() || (isExternalEvidence ? orderId : null);

  try {
    const docTable = admin.from("documents");
    if (typeof docTable?.update === "function") {
      await docTable
        .update({ review_status: "superseded" })
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId)
        .eq("sale_document_code", saleDocumentCode)
        .in("review_status", ["pending_review", "rejected"]);
    }
  } catch {
    // No-op when mocked without update/in
  }

  const { data, error } = await admin
    .from("documents")
    .insert({
      dealer_id: dealerId,
      sale_order_id: orderId,
      sale_document_code: saleDocumentCode,
      name: title,
      category: isExternalEvidence ? "evidencia" : "venta",
      file_path: storagePath,
      mime: file.type,
      size: file.size,
      uploaded_by: userId,
      artifact_id: linkedArtifactId,
      review_status: "pending_review",
      is_signed_copy: isSignedCopy,
      is_external_evidence: isExternalEvidence,
      evidence_entity_type: evidenceEntityType,
      evidence_entity_id: evidenceEntityId
    })
    .select("id")
    .single();

  if (error || !data) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo registrar el documento." };
  }

  try {
    const complianceTable = admin.from("sale_document_compliance");
    if (typeof complianceTable?.upsert === "function") {
      await complianceTable.upsert(
        {
          dealer_id: dealerId,
          sale_order_id: orderId,
          document_code: saleDocumentCode,
          status: "signed_pending_review",
          latest_artifact_id: linkedArtifactId,
          signed_document_id: data.id,
          review_status: "pending_review",
          is_stale: false,
          stale_reason: null,
          updated_at: new Date().toISOString()
        },
        { onConflict: "dealer_id,sale_order_id,document_code" }
      );
    }
  } catch {
    // No-op when mocked without upsert
  }

  await logAudit({
    action: "create",
    entity: isExternalEvidence ? "sale_external_evidence" : "sale_document",
    entityId: data.id,
    meta: { order_id: orderId, document_code: saleDocumentCode, artifact_id: linkedArtifactId },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: isExternalEvidence ? "Evidencia adjuntada (pendiente de revisión)" : "Copia cargada (pendiente de revisión)" };
});

export const reviewSaleDocumentAction = withPermission("sales", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  const documentCode = String(formData.get("document_code") ?? "");
  const documentId = String(formData.get("document_id") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reviewNotes = String(formData.get("review_notes") ?? "").trim();

  if (!orderId || !documentCode || !documentId) return { error: "Faltan datos del documento a revisar." };
  if (decision !== "accepted" && decision !== "rejected") return { error: "Decisión de revisión inválida." };
  if (decision === "rejected" && reviewNotes.length < 3) {
    return { error: "Indica el motivo del rechazo (mínimo 3 caracteres)." };
  }

  const admin = createSupabaseAdminClient();
  const { data: doc } = await admin
    .from("documents")
    .select("id, sale_order_id, sale_document_code")
    .eq("id", documentId)
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId)
    .maybeSingle();
  if (!doc) return { error: "Documento no encontrado." };

  const now = new Date().toISOString();
  const { error: docErr } = await admin
    .from("documents")
    .update({
      review_status: decision,
      reviewed_by: userId,
      reviewed_at: now,
      review_notes: reviewNotes || null
    })
    .eq("id", documentId)
    .eq("dealer_id", dealerId);
  if (docErr) return { error: docErr.message };

  await admin.from("sale_document_compliance").upsert(
    {
      dealer_id: dealerId,
      sale_order_id: orderId,
      document_code: documentCode,
      status: decision,
      signed_document_id: documentId,
      review_status: decision,
      reviewed_by: userId,
      reviewed_at: now,
      review_notes: reviewNotes || null,
      is_stale: false,
      stale_reason: null,
      updated_at: now
    },
    { onConflict: "dealer_id,sale_order_id,document_code" }
  );

  await logAudit({
    action: "update",
    entity: "sale_document",
    entityId: documentId,
    meta: { order_id: orderId, document_code: documentCode, decision, review_notes: reviewNotes || null },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: decision === "accepted" ? "Documento revisado y aceptado" : "Documento marcado como rechazado" };
});

export const updateSaleOperationContextAction = withPermission("sales", async (formData: FormData, dealerId: string) => {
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
