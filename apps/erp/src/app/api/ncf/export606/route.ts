import { createHash, randomUUID } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { buildDgii606Report, Dgii606ValidationError, dgii606NcfRows, summarizeDgii606ByType, summarizeDgii606Text, type Dgii606Document, type Dgii606DocumentIssue, type Dgii606Payment } from "@/lib/dgii-606";
import { summarizeNcfSequencesByIssuer } from "@/lib/dgii-ncf-sequence";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";

export const runtime = "nodejs";

const MAX_REPORT_RECORDS = 10_000;
const MAX_REQUEST_BODY_BYTES = 512 * 1024;
const PAGE_SIZE = 1_000;
const DGII_606_FORMAT_VERSION = "DGII-606-2026-02";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
type ExportSession = Awaited<ReturnType<typeof requireActiveDealer>>;

async function authorize() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) return { error: NextResponse.json({ error: "Sin concesionario activo." }, { status: 401, headers: { "Cache-Control": "private, no-store" } }) };
  if (!permissions.has("ncf.supplier_tax_documents")) {
    return { error: NextResponse.json({ error: "No tienes permiso para exportar el 606." }, { status: 403, headers: { "Cache-Control": "private, no-store" } }) };
  }
  return { session, dealerId };
}

function validateExportInput(input: {
  period: unknown;
  preview: unknown;
  excludedIds: unknown;
  expected_sha256: unknown;
  expected_confirmation_sha256: unknown;
}, maxExcludedIds: number, requireUniqueIds = true) {
  if (typeof input.period !== "string" || !/^\d{4}(0[1-9]|1[0-2])$/.test(input.period)) {
    return { error: NextResponse.json({ error: "Selecciona un período válido en formato AAAAMM." }, { status: 400, headers: { "Cache-Control": "private, no-store" } }) };
  }
  if (input.preview !== undefined && typeof input.preview !== "boolean") {
    return { error: NextResponse.json({ error: "La solicitud del 606 no es válida." }, { status: 400, headers: { "Cache-Control": "private, no-store" } }) };
  }
  const excludedIds = input.excludedIds === undefined ? [] : input.excludedIds;
  if (!Array.isArray(excludedIds) || excludedIds.length > maxExcludedIds ||
    excludedIds.some((id) => typeof id !== "string" || !UUID_PATTERN.test(id)) ||
    (requireUniqueIds && new Set(excludedIds).size !== excludedIds.length)) {
    return { error: NextResponse.json({ error: "La lista de facturas a excluir no es válida." }, { status: 400, headers: { "Cache-Control": "private, no-store" } }) };
  }
  for (const hash of [input.expected_sha256, input.expected_confirmation_sha256]) {
    if (hash !== undefined && (typeof hash !== "string" || !HASH_PATTERN.test(hash))) {
      return { error: NextResponse.json({ error: "La confirmación de vista previa no es válida." }, { status: 400, headers: { "Cache-Control": "private, no-store" } }) };
    }
  }
  return {
    period: input.period,
    previewOnly: input.preview === true,
    excludedIds: excludedIds as string[],
    expectedHash: input.expected_sha256 as string | undefined,
    expectedConfirmationHash: input.expected_confirmation_sha256 as string | undefined
  };
}

async function readJsonBody(request: NextRequest): Promise<unknown | NextResponse> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    return NextResponse.json({ error: "El contenido debe ser JSON." }, { status: 415, headers: { "Cache-Control": "private, no-store" } });
  }
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json({ error: "La solicitud supera el tamaño permitido." }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!request.body) return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel();
        return NextResponse.json({ error: "La solicitud supera el tamaño permitido." }, { status: 413, headers: { "Cache-Control": "private, no-store" } });
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown;
  } catch {
    return NextResponse.json({ error: "El cuerpo JSON no es válido." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const auth = await authorize();
  if (auth.error) return auth.error;
  const body = await readJsonBody(request);
  if (body instanceof NextResponse) return body;
  if (!body || typeof body !== "object" || Array.isArray(body) ||
    Object.keys(body).some((key) => !["period", "preview", "excludedIds", "expected_sha256", "expected_confirmation_sha256"].includes(key))) {
    return NextResponse.json({ error: "La solicitud del 606 no es válida." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  const input = validateExportInput(body as Record<string, unknown> as Parameters<typeof validateExportInput>[0], MAX_REPORT_RECORDS);
  if (input.error) return input.error;
  return generateExport(auth.session, auth.dealerId, input.period, input.previewOnly, input.excludedIds, input.expectedHash, input.expectedConfirmationHash);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const auth = await authorize();
  if (auth.error) return auth.error;
  const params = request.nextUrl.searchParams;
  const input = validateExportInput({
    period: params.get("period") ?? "",
    preview: params.get("preview") === "1",
    excludedIds: params.get("exclude") ? params.get("exclude")!.split(",") : [],
    expected_sha256: params.get("expected_sha256") ?? undefined,
    expected_confirmation_sha256: params.get("expected_confirmation_sha256") ?? undefined
  }, 200, false);
  if (input.error) return input.error;
  return generateExport(auth.session, auth.dealerId, input.period, input.previewOnly, input.excludedIds, input.expectedHash, input.expectedConfirmationHash);
}

type SupplierTaxDocumentRecord = {
  id: string;
  dealer_id: string;
  supplier_name: string;
  supplier_document_enc: string | null;
  supplier_document_type: number | null;
  ncf: string;
  modified_ncf: string | null;
  issue_date: string;
  expense_type: number;
  currency: "DOP" | "USD";
  exchange_rate: number;
  amount_services: number;
  amount_goods: number;
  itbis_facturado: number;
  itbis_proportionality: number;
  itbis_to_cost: number;
  invoice_itbis_retained: number;
  invoice_isr_retained: number;
  invoice_isr_retention_type: number | null;
  itbis_perceived: number;
  isr_perceived: number;
  isc: number;
  other_taxes: number;
  legal_tip: number;
  default_payment_form: number;
  ecf_status: string;
  source_file_path: string | null;
  record_status: string;
};

type SupplierTaxPaymentRecord = {
  id: string;
  document_id: string;
  paid_at: string;
  amount_paid: number;
  payment_form: number;
  exchange_rate: number;
  itbis_retained: number;
  isr_retention_type: number | null;
  isr_retained: number;
  record_status: string;
};

async function generateExport(
  session: ExportSession,
  dealerId: string,
  period: string,
  previewOnly: boolean,
  excludedIds: string[],
  expectedHash: string | undefined,
  expectedConfirmationHash: string | undefined
): Promise<NextResponse> {
  if (!previewOnly && (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash) || !expectedConfirmationHash || !/^[a-f0-9]{64}$/.test(expectedConfirmationHash))) {
    return NextResponse.json({ error: "Genera una vista previa válida antes de descargar el TXT 606." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(4, 6));
  const startDate = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const supabase = await createSupabaseServerClient();
  const { data: issuer, error: issuerError } = await supabase.from("dealers").select("issuer_document").eq("id", dealerId).maybeSingle();
  if (issuerError) return NextResponse.json({ error: "No se pudieron leer los datos fiscales del emisor." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  let issuedDocuments: SupplierTaxDocumentRecord[];
  try {
    issuedDocuments = await readPaginatedRows<SupplierTaxDocumentRecord>((from, to) => supabase.from("supplier_tax_documents")
      .select("id, dealer_id, supplier_name, supplier_document_enc, supplier_document_type, ncf, modified_ncf, issue_date, expense_type, currency, exchange_rate, amount_services, amount_goods, itbis_facturado, itbis_proportionality, itbis_to_cost, itbis_perceived, isr_perceived, isc, other_taxes, legal_tip, default_payment_form, ecf_status, source_file_path, record_status, invoice_itbis_retained, invoice_isr_retained, invoice_isr_retention_type")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("issue_date")
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_REPORT_RECORDS);
  } catch {
    return NextResponse.json({ error: "No se pudieron leer las facturas del período." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
  if ((issuedDocuments?.length ?? 0) > MAX_REPORT_RECORDS) {
    return NextResponse.json({ error: "El período supera los 10,000 registros permitidos por el 606." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!issuer?.issuer_document) {
    return NextResponse.json({ error: "Completa el documento fiscal del emisor en Configuración." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let paymentEvents: SupplierTaxPaymentRecord[];
  try {
    paymentEvents = await readPaginatedRows<SupplierTaxPaymentRecord>((from, to) => supabase.from("supplier_tax_document_payments")
      .select("id, document_id, paid_at, amount_paid, payment_form, exchange_rate, itbis_retained, isr_retention_type, isr_retained, record_status")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("paid_at", startDate)
      .lt("paid_at", endDate)
      .order("paid_at")
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_REPORT_RECORDS);
  } catch {
    return NextResponse.json({ error: "No se pudieron leer los pagos del período." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
  if ((paymentEvents?.length ?? 0) > MAX_REPORT_RECORDS) {
    return NextResponse.json({ error: "El período supera los 10,000 eventos de pago; divide la revisión y consulta soporte." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  const documentsById = new Map((issuedDocuments ?? []).map((document) => [document.id, document]));
  const includedIds = new Set(documentsById.keys());
  const lateRetentionIds = [...new Set((paymentEvents ?? [])
    .filter((payment) => Number(payment.itbis_retained) > 0 || Number(payment.isr_retained) > 0)
    .map((payment) => payment.document_id))]
    .filter((id) => !includedIds.has(id));

  if (lateRetentionIds.length) {
    for (const idBatch of splitIntoChunks(lateRetentionIds, 250)) {
      const { data: lateDocuments, error } = await supabase.from("supplier_tax_documents")
         .select("id, dealer_id, supplier_name, supplier_document_enc, supplier_document_type, ncf, modified_ncf, issue_date, expense_type, currency, exchange_rate, amount_services, amount_goods, itbis_facturado, itbis_proportionality, itbis_to_cost, itbis_perceived, isr_perceived, isc, other_taxes, legal_tip, default_payment_form, ecf_status, source_file_path, record_status, invoice_itbis_retained, invoice_isr_retained, invoice_isr_retention_type")
        .eq("dealer_id", dealerId)
        .eq("record_status", "active")
        .in("id", idBatch);
      if (error) return NextResponse.json({ error: "No se pudieron leer facturas con retenciones de períodos anteriores." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
      for (const document of lateDocuments ?? []) documentsById.set(document.id, document);
    }
  }

  let text: string;
  let excluded: Dgii606DocumentIssue[];
  try {
    const documents: Dgii606Document[] = [...documentsById.values()].map((document) => ({
      id: document.id,
      supplier_name: document.supplier_name,
      supplier_document: document.supplier_document_enc ? decryptPii(document.supplier_document_enc) : null,
      supplier_document_type: document.supplier_document_type,
      ncf: document.ncf,
      modified_ncf: document.modified_ncf,
      issue_date: document.issue_date,
      expense_type: document.expense_type,
      currency: document.currency,
      exchange_rate: document.exchange_rate,
      amount_services: document.amount_services,
      amount_goods: document.amount_goods,
      itbis_facturado: document.itbis_facturado,
      itbis_proportionality: document.itbis_proportionality,
      itbis_to_cost: document.itbis_to_cost,
      invoice_itbis_retained: document.invoice_itbis_retained,
      invoice_isr_retained: document.invoice_isr_retained,
      invoice_isr_retention_type: document.invoice_isr_retention_type,
      itbis_perceived: document.itbis_perceived,
      isr_perceived: document.isr_perceived,
      isc: document.isc,
      other_taxes: document.other_taxes,
      legal_tip: document.legal_tip,
      default_payment_form: document.default_payment_form,
      ecf_status: document.ecf_status,
      source_file_path: document.source_file_path
    }));
    const activePayments: Dgii606Payment[] = (paymentEvents ?? [])
      .filter((payment) => documentsById.has(payment.document_id))
      .map((payment) => ({
        document_id: payment.document_id,
        paid_at: payment.paid_at,
        amount_paid: payment.amount_paid,
        payment_form: payment.payment_form,
        exchange_rate: payment.exchange_rate,
        itbis_retained: payment.itbis_retained,
        isr_retention_type: payment.isr_retention_type,
        isr_retained: payment.isr_retained
      }));
    ({ text, excluded } = buildDgii606Report({ issuerDocument: issuer.issuer_document, period, documents, payments: activePayments, excludedDocumentIds: new Set(excludedIds) }));
  } catch (error) {
    if (error instanceof Dgii606ValidationError) {
      if (previewOnly) return NextResponse.json({ ready: false, period, records: 0, issues: error.issues, failures: error.documentIssues }, { headers: { "Cache-Control": "private, no-store" } });
      return NextResponse.json({ error: error.issues.join(" ") }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "No se pudieron preparar los datos fiscales. Verifica PII_KEY y el estado de los documentos." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const hash = createHash("sha256").update(text, "utf8").digest("hex");
  const confirmationHash = createHash("sha256").update(JSON.stringify({
    version: 1,
    dealer_id: dealerId,
    period,
    text,
    excluded: excluded
      .map(({ document_id, ncf, issues }) => ({ document_id, ncf, issues: [...issues].sort() }))
      .sort((left, right) => left.document_id.localeCompare(right.document_id))
  }), "utf8").digest("hex");
  if (!previewOnly && (hash !== expectedHash || confirmationHash !== expectedConfirmationHash)) {
    return NextResponse.json({ error: "Los datos del período o sus exclusiones cambiaron después de la vista previa. Actualízala antes de descargar." }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }
  const { records: recordCount, totalAmount: totalAmountDop, itbis: itbisDop } = summarizeDgii606Text(text);
  if (previewOnly) {
    return NextResponse.json({
      ready: true,
      period,
      records: recordCount,
      total_amount_dop: totalAmountDop,
      itbis_dop: itbisDop,
      by_type: summarizeDgii606ByType(text),
      sequences: summarizeNcfSequencesByIssuer(dgii606NcfRows(text)),
      sha256: hash,
      confirmation_sha256: confirmationHash,
      format_version: DGII_606_FORMAT_VERSION,
      excluded
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const reportId = randomUUID();
  const filePath = `${dealerId}/606/${reportId}.txt`;
  const adminSupabase = createSupabaseAdminClient();
  try {
    const { error: auditError } = await adminSupabase.from("audit_logs").insert({
      dealer_id: dealerId,
      actor_id: session.profile.id,
      action: "custom",
      entity: "dgii_report",
      entity_id: reportId,
      meta: { event: "export_606_artifact_prepared", period, records: recordCount, sha256: hash, confirmation_sha256: confirmationHash, format_version: DGII_606_FORMAT_VERSION, ...(excluded.length ? { excluded_documents: excluded } : {}) }
    });
    if (auditError) throw auditError;
  } catch {
    return NextResponse.json({ error: "No se pudo guardar la evidencia de auditoría; la descarga no se completó." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const { error: uploadError } = await adminSupabase.storage.from("tax-documents").upload(
    filePath,
    new Blob([text], { type: "text/plain" }),
    { contentType: "text/plain", upsert: false }
  );
  if (uploadError) return NextResponse.json({ error: "No se pudo guardar el TXT en el expediente privado." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const { error: reportError } = await adminSupabase.from("supplier_tax_606_reports").insert({
    id: reportId,
    dealer_id: dealerId,
    period,
    format_version: DGII_606_FORMAT_VERSION,
    sha256: hash,
    record_count: recordCount,
    file_path: filePath,
    generated_by: session.profile.id
  });
  if (reportError) {
    let cleanupFailed = false;
    try {
      cleanupFailed = Boolean((await adminSupabase.storage.from("tax-documents").remove([filePath])).error);
    } catch {
      cleanupFailed = true;
    }
    if (cleanupFailed) {
      console.error("No se pudo limpiar el objeto 606 preparado tras fallar el registro del reporte.", { reportId });
      return NextResponse.json({ error: "No se pudo registrar el TXT 606; la limpieza del archivo quedó pendiente." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "No se pudo registrar la generación del TXT." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const issuerDigits = issuer.issuer_document.replace(/\D/g, "");
  return new NextResponse(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="DGII_F_606_${issuerDigits}_${period}.TXT"`,
      "Cache-Control": "private, no-store",
      "X-DGII-606-Report-Id": reportId
    }
  });
}
