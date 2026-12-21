import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import { buildIr17RetentionSummary, computePurchaseItbis, computeSalesItbis, convertTaxAmountToDop } from "@/lib/it1";
import { dgii608PeriodRange } from "@/lib/dgii-608";
import { DeclaracionesClient } from "./declaraciones-client";

const PAGE_SIZE = 1_000;
const MAX_ROWS = 20_000;

type Currency = "DOP" | "USD";
type InvoiceTaxRow = { id: string; itbis: number; currency: Currency; sale_orders: { exchange_rate: number | null } | null };
type RejectedTransmissionRow = { id: string; invoice_id: string };
type AdjustmentTaxRow = { id: string; ecf_type: string; itbis: number; currency: Currency; original_invoice_id: string };
type AdjustmentInvoiceRateRow = { id: string; sale_orders: { exchange_rate: number | null } | null };
type SupplierDocumentTaxRow = { id: string; ncf: string; document_kind: string; currency: Currency; exchange_rate: number; itbis_facturado: number; itbis_to_cost: number; itbis_proportionality: number; itbis_perceived: number; isr_perceived: number };
type SupplierRetentionRow = { id: string; payment_id: string | null; exchange_rate: number; itbis_retained: number; isr_retention_type: number | null; isr_retained: number; supplier_tax_documents: { currency: Currency } | null };
type AmortizationTaxRow = { id: string; itbis_retained: number; currency: Currency; receivables: { sale_orders: { exchange_rate: number | null } | null } | null };
type ForeignRetentionRow = { id: string; payment_id: string | null; currency: Currency; exchange_rate: number; isr_retention_type: number | null; isr_retained: number };
type It1Values = {
  itbisVentas: number | null;
  itbisComprasFacturado: number | null;
  itbisLlevadoAlCosto: number | null;
  itbisProporcionalidad: number | null;
  itbisPercibido: number | null;
  itbisRetenidoPorTerceros: number | null;
};
type Ir17Values = {
  itbisRetenidoATerceros: number | null;
  isrPercibido: number | null;
  isrRetenidoATerceros: number | null;
  isrPorTipo: Array<{ tipo: number; count: number; total: number }>;
};

export default async function DeclaracionesPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.dgii_reports")) redirect("/unauthorized");

  const { period: rawPeriod } = await searchParams;
  const now = new Date().toISOString().slice(0, 7).replace("-", "");
  const period = /^\d{4}(0[1-9]|1[0-2])$/.test(rawPeriod ?? "") ? rawPeriod! : now;
  const startDate = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(4, 6)), 1)).toISOString().slice(0, 10);

  const { start: adjustmentsStart, end: adjustmentsEnd } = dgii608PeriodRange(period);

  const supabase = await createSupabaseServerClient();
  const [invoices, adjustments, documents, payments, amortizations, foreignRetentions, balanceResult] = await Promise.all([
    readPaginatedRows<InvoiceTaxRow>((from, to) => supabase.from("invoices")
      .select("id, itbis, currency, sale_orders!invoices_order_id_fkey(exchange_rate)")
      .eq("dealer_id", dealerId)
      .eq("status", "emitted")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    // Notas de débito (E33) y de crédito (E34) aceptadas por la DGII, por su fecha de envío en hora de RD.
    readPaginatedRows<AdjustmentTaxRow>((from, to) => supabase.from("ecf_adjustments")
      .select("id, ecf_type, itbis, currency, original_invoice_id")
      .eq("dealer_id", dealerId)
      .in("status", ["accepted", "accepted_conditional"])
      .gte("sent_at", adjustmentsStart)
      .lt("sent_at", adjustmentsEnd)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    readPaginatedRows<SupplierDocumentTaxRow>((from, to) => supabase.from("supplier_tax_documents")
      .select("id, ncf, document_kind, currency, exchange_rate, itbis_facturado, itbis_to_cost, itbis_proportionality, itbis_perceived, isr_perceived")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    readPaginatedRows<SupplierRetentionRow>((from, to) => supabase.from("supplier_tax_document_payments")
      .select("id, payment_id, exchange_rate, itbis_retained, isr_retention_type, isr_retained, supplier_tax_documents!supplier_tax_document_payments_document_id_dealer_id_fkey(currency)")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("paid_at", startDate)
      .lt("paid_at", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    readPaginatedRows<AmortizationTaxRow>((from, to) => supabase.from("amortizations")
      .select("id, itbis_retained, currency, receivables!amortizations_receivable_id_fkey(sale_orders!receivables_sale_order_id_fkey(exchange_rate))")
      .eq("dealer_id", dealerId)
      .not("paid_at", "is", null)
      .gte("paid_at", startDate)
      .lt("paid_at", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    readPaginatedRows<ForeignRetentionRow>((from, to) => supabase.from("foreign_service_payments")
      .select("id, payment_id, currency, exchange_rate, isr_retention_type, isr_retained")
      .eq("dealer_id", dealerId)
      .not("isr_retained_at", "is", null)
      .gte("isr_retained_at", startDate)
      .lt("isr_retained_at", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS, { failOnIncomplete: true }),
    supabase.from("tax_period_balances")
      .select("itbis_credit_balance")
      .eq("dealer_id", dealerId)
      .eq("period", period)
      .maybeSingle()
  ]);
  if (balanceResult.error) throw new Error("No se pudo cargar el saldo a favor anterior del IT-1.");

  // Un e-CF rechazado por la DGII no existe fiscalmente: solo consultar facturas del período actual.
  const invoiceIds = invoices.map((invoice) => invoice.id);
  const invoiceIdChunks = Array.from({ length: Math.ceil(invoiceIds.length / 200) }, (_, index) => invoiceIds.slice(index * 200, (index + 1) * 200));
  const rejectedTransmissions: RejectedTransmissionRow[] = [];
  for (let index = 0; index < invoiceIdChunks.length; index += 5) {
    const batch = await Promise.all(invoiceIdChunks.slice(index, index + 5).map((ids) => readPaginatedRows<RejectedTransmissionRow>((from, to) => supabase.from("ecf_transmissions")
        .select("id, invoice_id")
        .eq("dealer_id", dealerId)
        .eq("status", "rejected")
        .in("invoice_id", ids)
        .order("id")
        .range(from, to), PAGE_SIZE, ids.length, { failOnIncomplete: true })));
    rejectedTransmissions.push(...batch.flat());
  }

  // La tasa de cambio de una nota es la de la factura original.
  const adjustmentInvoiceIds = [...new Set(adjustments.map((row) => row.original_invoice_id))];
  const adjustmentRates = new Map<string, number | null>();
  for (let index = 0; index < adjustmentInvoiceIds.length; index += 200) {
    const { data, error } = await supabase.from("invoices")
      .select("id, sale_orders!invoices_order_id_fkey(exchange_rate)")
      .eq("dealer_id", dealerId)
      .in("id", adjustmentInvoiceIds.slice(index, index + 200));
    if (error) throw new Error("No se pudo cargar la tasa de cambio de las notas del IT-1.");
    if (data === null) throw new Error("No se pudo completar la lectura de facturas originales de las notas del IT-1.");
    for (const row of data as AdjustmentInvoiceRateRow[]) adjustmentRates.set(row.id, row.sale_orders?.exchange_rate ?? null);
  }
  if (adjustmentRates.size !== adjustmentInvoiceIds.length) throw new Error("No se pudo completar la lectura de facturas originales de las notas del IT-1.");

  const round = (value: number) => Math.round(value * 100) / 100;
  const sum = <T,>(rows: T[], pick: (row: T) => number) => round(rows.reduce((total, row) => total + Number(pick(row)), 0));

  const emptyIt1: It1Values = {
    itbisVentas: null,
    itbisComprasFacturado: null,
    itbisLlevadoAlCosto: null,
    itbisProporcionalidad: null,
    itbisPercibido: null,
    itbisRetenidoPorTerceros: null
  };
  let it1Values = emptyIt1;
  let it1Error: string | null = null;
  const hasUnclassifiedCreditNote = documents.some((row) =>
    row.document_kind === "invoice" && (row.ncf.startsWith("B04") || row.ncf.startsWith("E34"))
  );
  try {
    if (hasUnclassifiedCreditNote) {
      throw new Error("Hay notas B04/E34 activas clasificadas como factura en este período. Contabilidad debe conciliarlas y obtener aprobación antes de calcular o presentar el IT-1; no se reclasificaron automáticamente.");
    }
    const purchaseItbis = computePurchaseItbis(documents.map((row) => ({
      id: row.id,
      documentKind: row.document_kind,
      currency: row.currency,
      exchangeRate: row.exchange_rate,
      itbisFacturado: row.itbis_facturado,
      itbisToCost: row.itbis_to_cost,
      itbisProportionality: row.itbis_proportionality,
      itbisPerceived: row.itbis_perceived
    })));
    it1Values = {
      itbisVentas: computeSalesItbis({
        invoices: invoices.map((row) => ({ id: row.id, itbis: row.itbis, currency: row.currency, exchangeRate: row.sale_orders?.exchange_rate ?? null })),
        rejectedInvoiceIds: new Set(rejectedTransmissions.map((row) => row.invoice_id)),
        adjustments: adjustments.map((row) => ({ id: row.id, ecfType: row.ecf_type === "E34" ? "E34" as const : "E33" as const, itbis: Number(row.itbis), currency: row.currency, exchangeRate: adjustmentRates.get(row.original_invoice_id) ?? null }))
      }),
      itbisComprasFacturado: purchaseItbis.facturado,
      itbisLlevadoAlCosto: purchaseItbis.llevadoAlCosto,
      itbisProporcionalidad: purchaseItbis.proporcionalidad,
      itbisPercibido: purchaseItbis.percibido,
      itbisRetenidoPorTerceros: sum(amortizations, (row) => convertTaxAmountToDop(row.itbis_retained, row.currency, row.receivables?.sale_orders?.exchange_rate ?? null, `Cobro ${row.id}`))
    };
  } catch (error) {
    it1Error = error instanceof Error ? error.message : "No se pudo calcular el IT-1 por datos fiscales inválidos.";
  }

  let ir17Values: Ir17Values = {
    itbisRetenidoATerceros: null,
    isrPercibido: null,
    isrRetenidoATerceros: null,
    isrPorTipo: []
  };
  let ir17Error: string | null = null;
  try {
    const isrSummary = buildIr17RetentionSummary({
      supplierPayments: payments.map((payment) => ({
        paymentId: payment.payment_id,
        currency: payment.supplier_tax_documents?.currency ?? "DOP",
        exchangeRate: Number(payment.exchange_rate),
        isrRetentionType: payment.isr_retention_type,
        isrRetained: Number(payment.isr_retained)
      })),
      foreignPayments: foreignRetentions.map((payment) => ({
        paymentId: payment.payment_id,
        currency: payment.currency,
        exchangeRate: Number(payment.exchange_rate),
        isrRetentionType: payment.isr_retention_type,
        isrRetained: Number(payment.isr_retained)
      }))
    });
    ir17Values = {
      itbisRetenidoATerceros: sum(payments, (row) => convertTaxAmountToDop(row.itbis_retained, row.supplier_tax_documents?.currency ?? "DOP", row.exchange_rate, `Retención compra ${row.id}`)),
      isrPercibido: sum(documents, (row) => convertTaxAmountToDop(row.isr_perceived, row.currency, row.exchange_rate, `Compra ${row.id}`)),
      isrRetenidoATerceros: isrSummary.total,
      isrPorTipo: isrSummary.byType
    };
  } catch (error) {
    ir17Error = error instanceof Error ? error.message : "No se pudo calcular el IR-17 por datos fiscales inválidos.";
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Declaraciones · IT-1 e IR-17"
        description="Resumen mensual del ITBIS y de las retenciones a terceros, prellenado desde las ventas y los comprobantes de compra."
      />
      <DeclaracionesClient
        summary={{
          period,
          ...it1Values,
          ...ir17Values,
          it1Error,
          ir17Error,
          saldoAnterior: Number(balanceResult.data?.itbis_credit_balance ?? 0),
        }}
      />
    </div>
  );
}
