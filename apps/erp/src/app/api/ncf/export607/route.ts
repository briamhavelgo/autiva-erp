import { createHash, randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { requireActiveDealer, logAudit } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { canEditModule } from "@/lib/permissions";
import { buildDgii607Text, Dgii607ValidationError, type Dgii607Invoice, type Dgii607PaymentSplit } from "@/lib/dgii-607";
import { readPaginatedRows } from "@/lib/read-paginated-rows";

export const runtime = "nodejs";

const MAX_REPORT_RECORDS = 65_000;
const PAGE_SIZE = 1_000;
const DGII_607_FORMAT_VERSION = "DGII-607-2026-02";

type InvoiceLineRecord = { amount: number; is_exempt: boolean };

type SalesInvoiceRecord = {
  id: string;
  ncf: string;
  ncf_type: string;
  issue_date: string;
  currency: "DOP" | "USD";
  total: number;
  payment_method: string | null;
  customer_snapshot: unknown;
  invoice_lines: InvoiceLineRecord[] | null;
  sale_orders: {
    sale_type: string;
    down_payment: number | null;
    financed_amount: number | null;
    exchange_rate: number | null;
    payment_method: string | null;
  } | null;
};

function mapPaymentBucket(method: string): keyof Dgii607PaymentSplit {
  const normalized = method
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (normalized.includes("efectivo")) return "efectivo";
  if (normalized.includes("transfer") || normalized.includes("cheque") || normalized.includes("deposito")) return "transferencia";
  if (normalized.includes("tarjeta")) return "tarjeta";
  if (normalized.includes("bono")) return "bonos";
  if (normalized.includes("permuta") || normalized.includes("trueque")) return "permuta";
  return "otras";
}

function paymentSplit(invoice: SalesInvoiceRecord): Dgii607PaymentSplit {
  const payments: Record<keyof Dgii607PaymentSplit, number> = { efectivo: 0, transferencia: 0, tarjeta: 0, credito: 0, bonos: 0, permuta: 0, otras: 0 };
  const total = Number(invoice.total);
  const financed = invoice.sale_orders?.sale_type === "financed" ? Number(invoice.sale_orders.financed_amount ?? 0) : 0;
  const bucket = mapPaymentBucket(invoice.payment_method ?? invoice.sale_orders?.payment_method ?? "");
  if (financed > 0 && financed < total) {
    payments.credito = financed;
    payments[bucket] += Math.round((total - financed) * 100) / 100;
  } else {
    payments[bucket] += total;
  }
  return payments;
}

export async function GET(request: NextRequest) {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) return NextResponse.json({ error: "Sin concesionario activo." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  if (!canEditModule(session.profile.role, "ncf")) {
    return NextResponse.json({ error: "No tienes permiso para exportar el 607." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const period = request.nextUrl.searchParams.get("period") ?? "";
  const previewOnly = request.nextUrl.searchParams.get("preview") === "1";
  const expectedHash = request.nextUrl.searchParams.get("expected_sha256");
  if (!/^\d{4}(0[1-9]|1[0-2])$/.test(period)) {
    return NextResponse.json({ error: "Selecciona un período válido en formato AAAAMM." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!previewOnly && (!expectedHash || !/^[a-f0-9]{64}$/.test(expectedHash))) {
    return NextResponse.json({ error: "Genera una vista previa válida antes de descargar el TXT 607." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(4, 6));
  const startDate = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const supabase = await createSupabaseServerClient();
  const { data: issuer, error: issuerError } = await supabase.from("dealers").select("issuer_document").eq("id", dealerId).maybeSingle();
  if (issuerError) return NextResponse.json({ error: "No se pudieron leer los datos fiscales del emisor." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  if (!issuer?.issuer_document) {
    return NextResponse.json({ error: "Completa el documento fiscal del emisor en Configuración." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let invoices: SalesInvoiceRecord[];
  try {
    invoices = await readPaginatedRows<SalesInvoiceRecord>((from, to) => supabase.from("invoices")
      .select("id, ncf, ncf_type, issue_date, currency, total, payment_method, customer_snapshot, invoice_lines(amount, is_exempt), sale_orders!invoices_order_id_fkey(sale_type, down_payment, financed_amount, exchange_rate, payment_method)")
      .eq("dealer_id", dealerId)
      .eq("status", "emitted")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("issue_date")
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_REPORT_RECORDS);
  } catch {
    return NextResponse.json({ error: "No se pudieron leer las ventas del período." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }
  if ((invoices?.length ?? 0) > MAX_REPORT_RECORDS) {
    return NextResponse.json({ error: "El período supera los 65,000 registros permitidos por el 607." }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
  }

  let build: ReturnType<typeof buildDgii607Text>;
  try {
    const documents: Dgii607Invoice[] = (invoices ?? []).map((invoice) => {
      const lines = invoice.invoice_lines ?? [];
      const montoFacturado = lines.filter((line) => !line.is_exempt).reduce((sum, line) => sum + Number(line.amount), 0);
      const otrosImpuestos = lines.filter((line) => line.is_exempt).reduce((sum, line) => sum + Number(line.amount), 0);

      const snapshot = (invoice.customer_snapshot ?? {}) as Record<string, unknown>;
      let customerDocument: string | null = null;
      let customerDocumentType: 1 | 2 | null = null;
      if (typeof snapshot.document_enc === "string" && snapshot.document_enc) {
        try {
          const digits = decryptPii(snapshot.document_enc).replace(/\D/g, "");
          if (digits && (snapshot.document_type === "rnc" || snapshot.document_type === "cedula")) {
            customerDocument = digits;
            customerDocumentType = snapshot.document_type === "rnc" ? 1 : 2;
          }
        } catch {
          customerDocument = null;
          customerDocumentType = null;
        }
      }

      return {
        id: invoice.id,
        ncf: invoice.ncf,
        issue_date: invoice.issue_date,
        currency: invoice.currency,
        exchange_rate: invoice.sale_orders?.exchange_rate ?? null,
        monto_facturado: Math.round(montoFacturado * 100) / 100,
        otros_impuestos: Math.round(otrosImpuestos * 100) / 100,
        itbis_facturado: Math.round((Number(invoice.total) - montoFacturado - otrosImpuestos) * 100) / 100,
        total: Number(invoice.total),
        customer_document: customerDocument,
        customer_document_type: customerDocumentType,
        payments: paymentSplit(invoice)
      };
    });
    build = buildDgii607Text({ issuerDocument: issuer.issuer_document, period, invoices: documents });
  } catch (error) {
    if (error instanceof Dgii607ValidationError) {
      if (previewOnly) return NextResponse.json({ ready: false, period, records: 0, issues: error.issues }, { headers: { "Cache-Control": "private, no-store" } });
      return NextResponse.json({ error: error.issues.join(" ") }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    }
    return NextResponse.json({ error: "No se pudieron preparar los datos fiscales. Verifica PII_KEY y el estado de las facturas." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  const { text, recordCount, excludedConsumo, excludedAmountDop, excludedEcf } = build;
  const hash = createHash("sha256").update(text, "utf8").digest("hex");
  if (!previewOnly && hash !== expectedHash) {
    return NextResponse.json({ error: "Los datos del período cambiaron después de la vista previa. Actualízala antes de descargar." }, { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  const detailRows = text.trimEnd().split("\r\n").slice(1).map((row) => row.split("|"));
  const montoDop = detailRows.reduce((sum, row) => sum + Number(row[7] ?? 0), 0);
  const itbisDop = detailRows.reduce((sum, row) => sum + Number(row[8] ?? 0), 0);
  const otrosDop = detailRows.reduce((sum, row) => sum + Number(row[14] ?? 0), 0);
  const totalDop = detailRows.reduce((sum, row) => sum + Number(row[16] ?? 0) + Number(row[17] ?? 0) + Number(row[18] ?? 0) + Number(row[19] ?? 0) + Number(row[20] ?? 0) + Number(row[21] ?? 0) + Number(row[22] ?? 0), 0);
  if (previewOnly) {
    return NextResponse.json({
      ready: true,
      period,
      records: recordCount,
      excluded_consumo: excludedConsumo,
      excluded_amount_dop: excludedAmountDop,
      excluded_ecf: excludedEcf,
      monto_facturado_dop: Math.round(montoDop * 100) / 100,
      itbis_dop: Math.round(itbisDop * 100) / 100,
      otros_impuestos_dop: Math.round(otrosDop * 100) / 100,
      total_dop: Math.round(totalDop * 100) / 100,
      sha256: hash,
      format_version: DGII_607_FORMAT_VERSION
    }, { headers: { "Cache-Control": "private, no-store" } });
  }

  const reportId = randomUUID();
  const filePath = `${dealerId}/607/${reportId}.txt`;
  const adminSupabase = createSupabaseAdminClient();
  const { error: uploadError } = await adminSupabase.storage.from("tax-documents").upload(
    filePath,
    new Blob([text], { type: "text/plain" }),
    { contentType: "text/plain", upsert: false }
  );
  if (uploadError) return NextResponse.json({ error: "No se pudo guardar el TXT en el expediente privado." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const { error: reportError } = await adminSupabase.from("sales_tax_607_reports").insert({
    id: reportId,
    dealer_id: dealerId,
    period,
    format_version: DGII_607_FORMAT_VERSION,
    sha256: hash,
    record_count: recordCount,
    file_path: filePath,
    generated_by: session.profile.id
  });
  if (reportError) {
    await adminSupabase.storage.from("tax-documents").remove([filePath]);
    return NextResponse.json({ error: "No se pudo registrar la generación del TXT." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  await logAudit({ action: "custom", entity: "dgii_report", entityId: reportId, meta: { event: "export_607", period, records: recordCount, sha256: hash, format_version: DGII_607_FORMAT_VERSION }, dealerId });
  const issuerDigits = issuer.issuer_document.replace(/\D/g, "");
  return new NextResponse(text, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Content-Disposition": `attachment; filename="DGII_F_607_${issuerDigits}_${period}.TXT"`,
      "Cache-Control": "private, no-store",
      "X-DGII-607-Report-Id": reportId
    }
  });
}
