import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { Payments609Client } from "./609-client";

export default async function Ncf609Page() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const [reportsResult, paymentsResult] = await Promise.all([
    supabase.from("sales_tax_609_reports")
      .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
      .eq("dealer_id", dealerId)
      .order("generated_at", { ascending: false })
      .limit(25),
    supabase.from("foreign_service_payments")
      .select("id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, related_party, document_number, document_date, currency, exchange_rate, amount, renta_presunta, isr_retained, isr_retained_at, notes")
      .eq("dealer_id", dealerId)
      .order("document_date", { ascending: false })
      .limit(200)
  ]);
  if (reportsResult.error) throw new Error("No se pudo cargar el historial del 609.");
  if (paymentsResult.error) throw new Error("No se pudieron cargar los pagos al exterior.");

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pagos al exterior DGII · 609"
        description="Registra los pagos por servicios a proveedores no residentes y prepara el TXT mensual con el ISR retenido."
      />
      <Payments609Client
        reports={(reportsResult.data ?? []).map((report) => ({ ...report, record_count: Number(report.record_count) }))}
        payments={(paymentsResult.data ?? []).map((payment) => ({
          ...payment,
          beneficiary_type: Number(payment.beneficiary_type),
          service_type: Number(payment.service_type),
          service_detail: Number(payment.service_detail),
          related_party: Boolean(payment.related_party),
          exchange_rate: Number(payment.exchange_rate),
          amount: Number(payment.amount),
          renta_presunta: Number(payment.renta_presunta),
          isr_retained: Number(payment.isr_retained)
        }))}
      />
    </div>
  );
}
