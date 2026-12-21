import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@autiva/ui/components";
import { fmtDate, fmtMoney } from "@/lib/format";
import { buildForeignPaymentPrefill, findPendingForeignPayments, type FinancePaymentRow } from "@/lib/foreign-payments-609";
import { findUnmarkedForeignPayables, type ForeignPayableRow } from "@/lib/foreign-payables-609";
import { Payments609Client } from "./609-client";
import { MarkPayable609Button } from "./mark-payable-609-button";

const FINANCE_PAYMENT_SELECT = "id, date, amount, currency, note, record_status, payables!payments_payable_id_fkey(description, is_609_reportable, suppliers(name, rnc, country_code, is_foreign))";

export default async function Ncf609Page({ searchParams }: { searchParams: Promise<{ payment?: string }> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.foreign_payments")) redirect("/unauthorized");
  const { payment: prefillPaymentId } = await searchParams;
  const supabase = await createSupabaseServerClient();

  const [reportsResult, paymentsResult, financePaymentsResult, linkedResult, b17DocumentsResult, b17SequenceResult, payablesResult] = await Promise.all([
    supabase.from("sales_tax_609_reports")
      .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
      .eq("dealer_id", dealerId)
      .order("generated_at", { ascending: false })
      .limit(25),
    supabase.from("foreign_service_payments")
      .select("id, beneficiary_name, beneficiary_type, beneficiary_id, country_code, service_type, service_detail, related_party, document_number, document_date, currency, exchange_rate, amount, renta_presunta, isr_retention_type, isr_retained, isr_retained_at, payment_id, notes")
      .eq("dealer_id", dealerId)
      .order("document_date", { ascending: false })
      .limit(200),
    supabase.from("payments")
      .select(FINANCE_PAYMENT_SELECT)
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .not("payable_id", "is", null)
      .order("date", { ascending: false })
      .limit(200),
    supabase.from("foreign_service_payments")
      .select("payment_id")
      .eq("dealer_id", dealerId)
      .not("payment_id", "is", null)
      .limit(500),
    supabase.from("supplier_tax_documents")
      .select("b17_payment_id")
      .eq("dealer_id", dealerId)
      .not("b17_payment_id", "is", null)
      .limit(500),
    supabase.from("b17_sequences")
      .select("range_start, range_end, current, valid_until, approval_reference, evidence_file_path, enabled")
      .eq("dealer_id", dealerId)
      .maybeSingle(),
    supabase.from("payables")
      .select("id, description, amount, currency, status, due_date, is_609_reportable, suppliers!payables_supplier_id_fkey(name, rnc, country_code, is_foreign)")
      .eq("dealer_id", dealerId)
      .neq("status", "cancelled")
      .eq("is_609_reportable", false)
      .order("due_date", { ascending: true })
      .limit(200)
  ]);
  if (reportsResult.error) throw new Error("No se pudo cargar el historial del 609.");
  if (paymentsResult.error) throw new Error("No se pudieron cargar los pagos al exterior.");
  if (financePaymentsResult.error || linkedResult.error) throw new Error("No se pudieron cargar los pagos de Finanzas.");
  if (b17DocumentsResult.error || b17SequenceResult.error) throw new Error("No se pudo cargar la configuración B17.");
  if (payablesResult.error) throw new Error("No se pudieron cargar las CxP de proveedores extranjeros.");

  const financePayments = (financePaymentsResult.data ?? []) as unknown as FinancePaymentRow[];
  const pendingForeignPayments = findPendingForeignPayments(financePayments, linkedResult.data ?? []);
  const prefillPayment = prefillPaymentId ? financePayments.find((financePayment) => financePayment.id === prefillPaymentId) ?? null : null;
  const prefill = prefillPayment ? buildForeignPaymentPrefill(prefillPayment) : null;
  const b17PaymentIds = new Set((b17DocumentsResult.data ?? []).map((document) => document.b17_payment_id).filter((id): id is string => Boolean(id)));
  const b17Sequence = b17SequenceResult.data
    ? {
        ...b17SequenceResult.data,
        range_start: Number(b17SequenceResult.data.range_start),
        range_end: Number(b17SequenceResult.data.range_end),
        current: Number(b17SequenceResult.data.current)
      }
    : null;
  const unmarkedForeignPayables = findUnmarkedForeignPayables(
    (payablesResult.data ?? []).map((payable) => ({ ...payable, amount: Number(payable.amount) })) as unknown as ForeignPayableRow[]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pagos al exterior DGII · 609"
        description="Registra los pagos por servicios a proveedores no residentes y prepara el TXT mensual con el ISR retenido."
      />
      {unmarkedForeignPayables.length ? (
        <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
          <h2 className="text-sm font-semibold">CxP extranjeras sin marcar 609</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Cuentas por pagar de proveedores no residentes que todavía no están marcadas para el 609. Revisa las que correspondan a servicios reportables; al marcarlas, sus pagos aparecerán en la lista de pendientes.
          </p>
          <ul className="mt-3 space-y-2">
            {unmarkedForeignPayables.slice(0, 12).map((payable) => (
              <li key={payable.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <span className="min-w-0">
                  {payable.supplierName} · {payable.description ?? "Sin descripción"} · {fmtMoney(payable.amount, payable.currency)}
                  {payable.dueDate ? ` · vence ${fmtDate(payable.dueDate)}` : ""} · {payable.status === "paid" ? "Pagada" : "Abierta"}
                </span>
                <MarkPayable609Button payableId={payable.id} />
              </li>
            ))}
          </ul>
          {unmarkedForeignPayables.length > 12 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Mostrando 12 de {unmarkedForeignPayables.length}. Marca las visibles y recarga para ver el resto.
            </p>
          ) : null}
        </section>
      ) : null}
      {pendingForeignPayments.length ? (
        <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
          <h2 className="text-sm font-semibold">Pagos al exterior sin 609</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Pagos registrados en Finanzas a proveedores no residentes que aún no tienen su registro 609. Ábrelos para precargar el formulario.
          </p>
          <ul className="mt-3 space-y-2">
            {pendingForeignPayments.slice(0, 12).map((payment) => (
              <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <span className="min-w-0">
                  {fmtDate(payment.date)} · {payment.supplierName} · {fmtMoney(payment.amount, payment.currency)}
                  {payment.description ? ` · ${payment.description}` : ""}
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/impuestos/609?payment=${payment.id}`}>Registrar el 609</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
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
          isr_retention_type: payment.isr_retention_type === null ? null : Number(payment.isr_retention_type),
          isr_retained: Number(payment.isr_retained),
          b17_issued: payment.payment_id ? b17PaymentIds.has(payment.payment_id) : false
        }))}
        prefill={prefill}
        b17Sequence={b17Sequence}
        canManageB17={session.profile.role === "owner" || session.profile.role === "admin"}
      />
    </div>
  );
}
