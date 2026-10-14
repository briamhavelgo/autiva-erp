import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { Ncf606Client } from "./606-client";

export default async function Ncf606Page() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const { data: documents, error: documentsError } = await supabase.from("supplier_tax_documents")
      .select("id, ncf, supplier_name, issue_date, currency, amount_goods, amount_services, itbis_facturado, ecf_status, record_status, source_mime, exchange_rate")
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .limit(100);
  if (documentsError) throw new Error("No se pudieron cargar las facturas de proveedor.");

  const ids = (documents ?? []).map((document) => document.id);
  const { data: payments, error: paymentsError } = ids.length
    ? await supabase.from("supplier_tax_document_payments")
      .select("id, document_id, payment_id, paid_at, amount_paid, itbis_retained, isr_retained, record_status, void_reason")
      .eq("dealer_id", dealerId)
      .in("document_id", ids)
      .order("paid_at", { ascending: false })
    : { data: [], error: null };
  if (paymentsError) throw new Error("No se pudieron cargar los pagos fiscales.");

  const { data: reports, error: reportsError } = await supabase.from("supplier_tax_606_reports")
    .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
    .eq("dealer_id", dealerId)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (reportsError) throw new Error("No se pudo cargar el historial del 606.");

  const currencies = new Map((documents ?? []).map((document) => [document.id, document.currency]));

  return (
    <div className="space-y-5">
      <PageHeader title="Compras DGII · 606" description="Registra facturas de proveedor y prepara el archivo mensual de compras." createHref="/ncf/606/new" createLabel="Registrar factura" />
      <Ncf606Client
        role={session.profile.role}
        documents={(documents ?? []).map((document) => ({
          id: document.id,
          ncf: document.ncf,
          supplier_name: document.supplier_name,
          issue_date: document.issue_date,
          currency: document.currency,
          total: Number(document.amount_goods) + Number(document.amount_services) + Number(document.itbis_facturado),
          ecf_status: document.ecf_status,
          record_status: document.record_status,
          source_mime: document.source_mime,
          exchange_rate: Number(document.exchange_rate)
        }))}
        payments={(payments ?? []).map((payment) => ({
          id: payment.id,
          document_id: payment.document_id,
          payment_id: payment.payment_id,
          paid_at: payment.paid_at,
          amount_paid: Number(payment.amount_paid),
          currency: currencies.get(payment.document_id) ?? "DOP",
          itbis_retained: Number(payment.itbis_retained),
          isr_retained: Number(payment.isr_retained),
          record_status: payment.record_status,
          void_reason: payment.void_reason
        }))}
        reports={(reports ?? []).map((report) => ({
          ...report,
          record_count: Number(report.record_count)
        }))}
      />
    </div>
  );
}