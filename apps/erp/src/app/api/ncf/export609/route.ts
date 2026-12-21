import { createHash, randomUUID } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer, logAudit } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { buildDgii609Text, Dgii609ValidationError, type Dgii609Payment } from "@/lib/dgii-609";
import { readPaginatedRows } from "@/lib/read-paginated-rows";

export const runtime = "nodejs";

const MAX_REPORT_RECORDS = 5_000;
const PAGE_SIZE = 1_000;
const DGII_609_FORMAT_VERSION = "DGII-609-2026-02";

type ForeignPaymentRecord = {
  id: string;
  beneficiary_name: string;
  beneficiary_type: number;
  beneficiary_id: string;
  country_code: string;
  service_type: number;
  service_detail: number;
  related_party: boolean;
  document_number: string;
  document_date: string;
  currency: "DOP" | "USD";
  exchange_rate: number;
  amount: number;
  renta_presunta: number;
  isr_retained: number;
  isr_retained_at: string | null;
};

export async function GET(request: NextRequest) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) return NextResponse.json({ error: "Sin concesionario activo." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  if (!permissions.has("ncf.foreign_payments")) {
    return NextResponse.json({ error: "No tienes permiso para exportar el 609." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const period = request.nextUrl.searchParams.get("period") ?? "";
  const previewOnly = request.nextUrl.searchParams.get("preview") === "1";
  const expectedHash = request.nextUrl.searchParams.get("expected_sha256");
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(period)) {
    return NextResponse.json({ error: "Selecciona un período válido en formato AAAAMM." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!previewOnly && (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash))) {
    return NextResponse.json({ error: "Genera una vista previa válida antes de descargar el TXT 609." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const startDate = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(4, 6)), 1)).toISOString().slice(0, 10);

  const supabase = await createSupabaseServerClient();
  const { data: issuer, error: issuerError } = await supabase.from("dealers").select("issuer_document").eq("id", dealerId).maybeSingle();
  if (issuerError) return NextResponse.json({ error: "No se pudieron leer los datos fiscales del emisor." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  if (!issuer?.issuer_document) {
    return NextResponse.json({ error: "Completa el documento fiscal del emisor en Configuración." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  // El período del 609 corresponde al mes del pago/retención (art. 305); si no hubo
  // retención se usa la fecha del documento.
  const periodFilter = [
    `and(isr_retained_at.gte.${startDate},isr_retained_at.lt.${endDate})`,
    `and(isr_retained_at.is.null,document_date.gte.${startDate},document_date.lt.${endDate})`
  ].join(",");

  let payments: ForeignPaymentRecord[];
  try {
    payments = await readPaginatedRows<ForeignPaymentRecord>((from, to) => supabase.from("foreign_service_payments")
      .select("id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, related_party, document_number, document_date, currency, exchange_rate, amount, renta_presunta, isr_retained, isr_retained_at")
      .eq("dealer_id", dealerId)
      .or(periodFilter)
      .order("document_date")
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_REPORT_RECORDS);
  } catch {
    return NextResponse.json({ error: "No se pudieron leer los pagos al exterior del período." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
  if ((payments?.length ?? 0) > MAX_REPORT_RECORDS) {
    return NextResponse.json({ error: "El período supera los 5,000 registros permitidos por el 609." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let build: ReturnType<typeof buildDgii609Text>;
  try {
    const records: Dgii609Payment[] = (payments ?? []).map((payment) => ({
      beneficiary_name: payment.beneficiary_name,
      beneficiary_type: payment.beneficiary_type === 2 ? 2 : 1,
      beneficiary_id: payment.beneficiary_id,
      country_code: payment.country_code,
      service_type: Number(payment.service_type),
      service_detail: Number(payment.service_detail),
      related_party: Boolean(payment.related_party),
      document_number: payment.document_number,
      document_date: payment.document_date,
      currency: payment.currency,
      exchange_rate: payment.exchange_rate,
      amount: payment.amount,
      renta_presunta: payment.renta_presunta,
      isr_retained: payment.isr_retained,
      isr_retained_at: payment.isr_retained_at
    }));
    build = buildDgii609Text({ issuerDocument: issuer.issuer_document, period, payments: records });
  } catch (error) {
    if (error instanceof Dgii609ValidationError) {
      if (previewOnly) return NextResponse.json({ ready: false, period, records: 0, issues: error.issues }, { headers: { "Cache-Control": "private, no-store" } });
      return NextResponse.json({ error: error.issues.join(" ") }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "No se pudieron preparar los datos fiscales." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const { text, recordCount } = build;
  const hash = createHash("sha256").update(text, "utf8").digest("hex");
  if (!previewOnly && hash !== expectedHash) {
    return NextResponse.json({ error: "Los datos del período cambiaron después de la vista previa. Actualízala antes de descargar." }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  const detailRows = text.trimEnd().split("\r\n").slice(1).map((row) => row.split("|"));
  const amountDop = detailRows.reduce((sum, row) => sum + Number(row[9] ?? 0), 0);
  const isrDop = detailRows.reduce((sum, row) => sum + Number(row[12] ?? 0), 0);
  if (previewOnly) {
    return NextResponse.json({
      ready: true,
      period,
      records: recordCount,
      amount_dop: Math.round(amountDop * 100) / 100,
      isr_dop: Math.round(isrDop * 100) / 100,
      sha256: hash,
      format_version: DGII_609_FORMAT_VERSION
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const reportId = randomUUID();
  const filePath = `${dealerId}/609/${reportId}.txt`;
  const adminSupabase = createSupabaseAdminClient();
  const { error: uploadError } = await adminSupabase.storage.from("tax-documents").upload(
    filePath,
    new Blob([text], { type: "text/plain" }),
    { contentType: "text/plain", upsert: false }
  );
  if (uploadError) return NextResponse.json({ error: "No se pudo guardar el TXT en el expediente privado." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const { error: reportError } = await adminSupabase.from("sales_tax_609_reports").insert({
    id: reportId,
    dealer_id: dealerId,
    period,
    format_version: DGII_609_FORMAT_VERSION,
    sha256: hash,
    record_count: recordCount,
    file_path: filePath,
    generated_by: session.profile.id
  });
  if (reportError) {
    await adminSupabase.storage.from("tax-documents").remove([filePath]);
    return NextResponse.json({ error: "No se pudo registrar la generación del TXT." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  await logAudit({ action: "custom", entity: "dgii_report", entityId: reportId, meta: { event: "export_609", period, records: recordCount, sha256: hash, format_version: DGII_609_FORMAT_VERSION }, dealerId });
  const issuerDigits = issuer.issuer_document.replace(/\D/g, "");
  return new NextResponse(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="DGII_F_609_${issuerDigits}_${period}.TXT"`,
      "Cache-Control": "private, no-store",
      "X-DGII-609-Report-Id": reportId
    }
  });
}
