import { createHash, randomUUID } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer, logAudit } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { buildDgii608Text, dgii608PeriodRange, Dgii608ValidationError, type Dgii608Cancellation } from "@/lib/dgii-608";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import { summarizeNcfSequences } from "@/lib/dgii-ncf-sequence";

export const runtime = "nodejs";

const MAX_REPORT_RECORDS = 4_999;
const PAGE_SIZE = 1_000;
const DGII_608_FORMAT_VERSION = "DGII-608-2026-02";

type CancelledInvoiceRecord = {
  id: string;
  ncf: string;
  issue_date: string;
  cancellation_type: number | null;
};

export async function GET(request: NextRequest) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) return NextResponse.json({ error: "Sin concesionario activo." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  if (!permissions.has("ncf.dgii_reports")) {
    return NextResponse.json({ error: "No tienes permiso para exportar el 608." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const period = request.nextUrl.searchParams.get("period") ?? "";
  const previewOnly = request.nextUrl.searchParams.get("preview") === "1";
  const expectedHash = request.nextUrl.searchParams.get("expected_sha256");
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(period)) {
    return NextResponse.json({ error: "Selecciona un período válido en formato AAAAMM." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!previewOnly && (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash))) {
    return NextResponse.json({ error: "Genera una vista previa válida antes de descargar el TXT 608." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const { start: startStamp, end: endStamp } = dgii608PeriodRange(period);

  const supabase = await createSupabaseServerClient();
  const { data: issuer, error: issuerError } = await supabase.from("dealers").select("issuer_document").eq("id", dealerId).maybeSingle();
  if (issuerError) return NextResponse.json({ error: "No se pudieron leer los datos fiscales del emisor." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  if (!issuer?.issuer_document) {
    return NextResponse.json({ error: "Completa el documento fiscal del emisor en Configuración." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let cancelled: CancelledInvoiceRecord[];
  try {
    cancelled = await readPaginatedRows<CancelledInvoiceRecord>((from, to) => supabase.from("invoices")
      .select("id, ncf, issue_date, cancellation_type")
      .eq("dealer_id", dealerId)
      .eq("status", "cancelled")
      .gte("cancelled_at", startStamp)
      .lt("cancelled_at", endStamp)
      .order("issue_date")
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_REPORT_RECORDS);
  } catch {
    return NextResponse.json({ error: "No se pudieron leer las anulaciones del período." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
  if ((cancelled?.length ?? 0) > MAX_REPORT_RECORDS) {
    return NextResponse.json({ error: "El período supera los 4,999 registros permitidos por el 608." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let build: ReturnType<typeof buildDgii608Text>;
  const cancellations: Dgii608Cancellation[] = (cancelled ?? []).map((invoice) => ({
    ncf: invoice.ncf,
    issue_date: invoice.issue_date,
    cancellation_type: Number(invoice.cancellation_type)
  }));
  try {
    build = buildDgii608Text({ issuerDocument: issuer.issuer_document, period, cancellations });
  } catch (error) {
    if (error instanceof Dgii608ValidationError) {
      if (previewOnly) return NextResponse.json({ ready: false, period, records: 0, issues: error.issues }, { headers: { "Cache-Control": "private, no-store" } });
      return NextResponse.json({ error: error.issues.join(" ") }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "No se pudieron preparar los datos fiscales." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const { text, recordCount, excludedEcf } = build;
  const hash = createHash("sha256").update(text, "utf8").digest("hex");
  if (!previewOnly && hash !== expectedHash) {
    return NextResponse.json({ error: "Los datos del período cambiaron después de la vista previa. Actualízala antes de descargar." }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  if (previewOnly) {
    // Los anulados tal como van en el TXT (sin los e-CF excluidos), en el mismo orden que el archivo.
    const previewCancellations = cancellations
      .filter((cancellation) => !cancellation.ncf.startsWith("E"))
      .sort((left, right) => left.issue_date.localeCompare(right.issue_date) || left.ncf.localeCompare(right.ncf))
      .map(({ ncf, issue_date, cancellation_type }) => ({ ncf, issue_date, cancellation_type }));
    return NextResponse.json({
      ready: true,
      period,
      records: recordCount,
      excluded_ecf: excludedEcf,
      sequences: summarizeNcfSequences((cancelled ?? []).map((invoice) => invoice.ncf)),
      cancellations: previewCancellations,
      sha256: hash,
      format_version: DGII_608_FORMAT_VERSION
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const reportId = randomUUID();
  const filePath = `${dealerId}/608/${reportId}.txt`;
  const adminSupabase = createSupabaseAdminClient();
  const { error: uploadError } = await adminSupabase.storage.from("tax-documents").upload(
    filePath,
    new Blob([text], { type: "text/plain" }),
    { contentType: "text/plain", upsert: false }
  );
  if (uploadError) return NextResponse.json({ error: "No se pudo guardar el TXT en el expediente privado." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const { error: reportError } = await adminSupabase.from("sales_tax_608_reports").insert({
    id: reportId,
    dealer_id: dealerId,
    period,
    format_version: DGII_608_FORMAT_VERSION,
    sha256: hash,
    record_count: recordCount,
    file_path: filePath,
    generated_by: session.profile.id
  });
  if (reportError) {
    await adminSupabase.storage.from("tax-documents").remove([filePath]);
    return NextResponse.json({ error: "No se pudo registrar la generación del TXT." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  await logAudit({ action: "custom", entity: "dgii_report", entityId: reportId, meta: { event: "export_608", period, records: recordCount, sha256: hash, format_version: DGII_608_FORMAT_VERSION }, dealerId });
  const issuerDigits = issuer.issuer_document.replace(/\D/g, "");
  return new NextResponse(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="DGII_F_608_${issuerDigits}_${period}.TXT"`,
      "Cache-Control": "private, no-store",
      "X-DGII-608-Report-Id": reportId
    }
  });
}
