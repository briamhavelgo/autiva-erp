import { createHash } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { renderToBuffer } from "@react-pdf/renderer";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { NextResponse, type NextRequest } from "next/server";
import { documentFileName } from "@/lib/document-file-name";
import { validateDocument } from "@/lib/document-validation";
import { logDeniedDgii606Download } from "@/lib/dgii-606-download-audit";
import { WithholdingCertificatePdf } from "@/lib/withholding-certificate-pdf";

export const runtime = "nodejs";

const ENTITY = "supplier_withholding_certificate" as const;

type RetentionPaymentRow = {
  readonly id: string;
  readonly paid_at: string;
  readonly created_at: string;
  readonly amount_paid: number;
  readonly exchange_rate: number;
  readonly itbis_retained: number;
  readonly isr_retention_type: number | null;
  readonly isr_retained: number;
  readonly record_status: string;
  readonly supplier_tax_documents: {
    readonly ncf: string;
    readonly supplier_name: string;
    readonly supplier_document_type: number | null;
    readonly supplier_document_enc: string | null;
    readonly currency: "DOP" | "USD";
    readonly record_status: string;
  } | null;
};

type DealerRow = {
  readonly name: string;
  readonly legal_name: string | null;
  readonly issuer_document_type: "rnc" | "cedula" | null;
  readonly issuer_document: string | null;
  readonly address: string | null;
};

type FiscalArtifactRow = {
  readonly id: string;
  readonly storage_path: string;
  readonly sha256: string;
};

const noStoreHeaders = { "Cache-Control": "private, no-store" } as const;

function certificateNumber(paymentId: string): string {
  return `RET-${paymentId.replace(/-/g, "").slice(0, 12).toUpperCase()}`;
}

function downloadResponse(bytes: Uint8Array, filename: string) {
  return new NextResponse(Uint8Array.from(bytes).buffer, {
    headers: {
      ...noStoreHeaders,
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(bytes.byteLength),
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    await logDeniedDgii606Download({
      dealerId: session?.profile?.dealer_id ?? null,
      actorId: session?.user.id ?? null,
      entity: ENTITY,
      entityId: id,
      reason: "no_active_dealer"
    });
    const target = !session
      ? new URL("/login", request.url)
      : new URL(session.dealer?.status === "suspended" || !session.profile.is_active ? "/suspended" : "/setup", request.url);
    return NextResponse.redirect(target, { headers: noStoreHeaders });
  }

  const dealerId = session.dealer.id;
  if (!permissions.has("ncf.supplier_tax_documents")) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: ENTITY, entityId: id, reason: "missing_permission" });
    return NextResponse.json({ error: "No tienes permiso para descargar constancias de retención." }, { status: 403, headers: noStoreHeaders });
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: payment, error: paymentError }, { data: dealer, error: dealerError }] = await Promise.all([
    supabase
      .from("supplier_tax_document_payments")
      .select("id, paid_at, created_at, amount_paid, exchange_rate, itbis_retained, isr_retention_type, isr_retained, record_status, supplier_tax_documents(ncf, supplier_name, supplier_document_type, supplier_document_enc, currency, record_status)")
      .eq("id", id)
      .eq("dealer_id", dealerId)
      .maybeSingle<RetentionPaymentRow>(),
    supabase
      .from("dealers")
      .select("name, legal_name, issuer_document_type, issuer_document, address")
      .eq("id", dealerId)
      .maybeSingle<DealerRow>()
  ]);

  if (paymentError || dealerError || !payment || !dealer || !payment.supplier_tax_documents) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: ENTITY, entityId: id, reason: "not_found_or_out_of_scope" });
    return NextResponse.json({ error: "No se encontró el pago fiscal solicitado." }, { status: 404, headers: noStoreHeaders });
  }
  if (payment.record_status !== "active" || payment.supplier_tax_documents.record_status !== "active" || (Number(payment.itbis_retained) <= 0 && Number(payment.isr_retained) <= 0)) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: ENTITY, entityId: id, reason: "not_eligible" });
    return NextResponse.json({ error: "Este pago no tiene retenciones activas para certificar." }, { status: 422, headers: noStoreHeaders });
  }

  const issuerDocument = (dealer.issuer_document ?? "").replace(/\D/g, "");
  const issuerDocumentType = dealer.issuer_document_type;
  if (!issuerDocument || (issuerDocumentType !== "rnc" && issuerDocumentType !== "cedula") || !validateDocument(issuerDocument, issuerDocumentType).verified) {
    return NextResponse.json({ error: "Completa un documento fiscal válido para el emisor antes de emitir la constancia." }, { status: 422, headers: noStoreHeaders });
  }
  const exchangeRate = Number(payment.exchange_rate);
  if (payment.supplier_tax_documents.currency === "USD" && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
    return NextResponse.json({ error: "El pago en USD no tiene una tasa de cambio válida para la constancia." }, { status: 422, headers: noStoreHeaders });
  }

  const admin = createSupabaseAdminClient();
  const findArtifact = () => admin
    .from("fiscal_artifacts")
    .select("id, storage_path, sha256")
    .eq("dealer_id", dealerId)
    .eq("artifact_type", "supplier_withholding_certificate")
    .eq("source_table", "supplier_tax_document_payments")
    .eq("source_id", id)
    .maybeSingle<FiscalArtifactRow>();

  const filename = documentFileName(payment.supplier_tax_documents.supplier_name, payment.supplier_tax_documents.ncf, "RETENCION");
  const existing = await findArtifact();
  if (existing.data) {
    const { data: stored, error: storageError } = await admin.storage.from("tax-documents").download(existing.data.storage_path);
    if (storageError || !stored) {
      await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: ENTITY, entityId: id, reason: "artifact_missing" });
      return NextResponse.json({ error: "La constancia archivada no está disponible. Contacta a soporte." }, { status: 500, headers: noStoreHeaders });
    }
    const bytes = new Uint8Array(await stored.arrayBuffer());
    const actualHash = createHash("sha256").update(bytes).digest("hex");
    if (actualHash !== existing.data.sha256) {
      await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: ENTITY, entityId: id, reason: "artifact_integrity" });
      return NextResponse.json({ error: "La constancia archivada no superó la verificación de integridad." }, { status: 409, headers: noStoreHeaders });
    }
    await logAudit({ action: "custom", entity: ENTITY, entityId: id, meta: { event: "download", artifact_id: existing.data.id, sha256: actualHash }, dealerId });
    return downloadResponse(bytes, filename);
  }

  let supplierDocument: string | null = null;
  if (payment.supplier_tax_documents.supplier_document_enc) {
    try {
      supplierDocument = decryptPii(payment.supplier_tax_documents.supplier_document_enc);
    } catch {
      return NextResponse.json({ error: "No se pudo leer la identificación del proveedor para la constancia." }, { status: 500, headers: noStoreHeaders });
    }
  }
  if (supplierDocument) {
    const supplierDocumentType = payment.supplier_tax_documents.supplier_document_type;
    if ((supplierDocumentType !== 1 && supplierDocumentType !== 2)
      || !validateDocument(supplierDocument, supplierDocumentType === 1 ? "rnc" : "cedula").verified) {
      return NextResponse.json({ error: "La identificación fiscal del proveedor no es válida para emitir la constancia." }, { status: 422, headers: noStoreHeaders });
    }
  }

  const generatedAt = new Date(payment.created_at);
  const buffer = await renderToBuffer(
    <WithholdingCertificatePdf
      certificateNumber={certificateNumber(id)}
      generatedAt={generatedAt}
      dealer={{
        name: dealer.name,
        legalName: dealer.legal_name,
        documentType: issuerDocumentType,
        document: issuerDocument,
        address: dealer.address
      }}
      supplier={{
        name: payment.supplier_tax_documents.supplier_name,
        documentType: payment.supplier_tax_documents.supplier_document_type === 1 || payment.supplier_tax_documents.supplier_document_type === 2
          ? payment.supplier_tax_documents.supplier_document_type
          : null,
        document: supplierDocument
      }}
      ncf={payment.supplier_tax_documents.ncf}
      paidAt={payment.paid_at}
      currency={payment.supplier_tax_documents.currency}
      exchangeRate={Number(payment.exchange_rate)}
      amountPaid={Number(payment.amount_paid)}
      itbisRetained={Number(payment.itbis_retained)}
      isrRetentionType={payment.isr_retention_type}
      isrRetained={Number(payment.isr_retained)}
    />
  );
  const bytes = new Uint8Array(buffer);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const storagePath = `fiscal-artifacts/${dealerId}/supplier-withholding/${id}/${sha256}.pdf`;
  const { error: uploadError } = await admin.storage.from("tax-documents").upload(storagePath, bytes, {
    contentType: "application/pdf",
    upsert: true,
    cacheControl: "0"
  });
  if (uploadError) {
    return NextResponse.json({ error: "No se pudo archivar la constancia privada." }, { status: 500, headers: noStoreHeaders });
  }

  const artifactInsert = await admin.from("fiscal_artifacts").insert({
    dealer_id: dealerId,
    artifact_type: "supplier_withholding_certificate",
    source_table: "supplier_tax_document_payments",
    source_id: id,
    storage_path: storagePath,
    sha256,
    mime_type: "application/pdf",
    metadata: {
      certificate_number: certificateNumber(id),
      ncf: payment.supplier_tax_documents.ncf,
      paid_at: payment.paid_at,
      itbis_retained: Number(payment.itbis_retained),
      isr_retained: Number(payment.isr_retained)
    },
    issued_at: generatedAt.toISOString(),
    created_by: session.user.id
  }).select("id").maybeSingle<{ id: string }>();

  let artifactId = artifactInsert.data?.id;
  if (artifactInsert.error || !artifactId) {
    const raced = await findArtifact();
    artifactId = raced.data?.id;
    if (!artifactId) {
      return NextResponse.json({ error: "No se pudo registrar el expediente de la constancia." }, { status: 500, headers: noStoreHeaders });
    }
  }

  await logAudit({ action: "custom", entity: ENTITY, entityId: id, meta: { event: "download", artifact_id: artifactId, sha256 }, dealerId });
  return downloadResponse(bytes, filename);
}
