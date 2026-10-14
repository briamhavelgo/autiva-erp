import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { redirect } from "next/navigation";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { readPaginatedRows } from "@/lib/read-paginated-rows";
import { DeclaracionesClient } from "./declaraciones-client";

const PAGE_SIZE = 1_000;
const MAX_ROWS = 20_000;

export default async function DeclaracionesPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");

  const { period: rawPeriod } = await searchParams;
  const now = new Date().toISOString().slice(0, 7).replace("-", "");
  const period = /^\d{4}(0[1-9]|1[0-2])$/.test(rawPeriod ?? "") ? rawPeriod! : now;
  const startDate = `${period.slice(0, 4)}-${period.slice(4, 6)}-01`;
  const endDate = new Date(Date.UTC(Number(period.slice(0, 4)), Number(period.slice(4, 6)), 1)).toISOString().slice(0, 10);

  const supabase = await createSupabaseServerClient();
  const [invoices, documents, payments, amortizations] = await Promise.all([
    readPaginatedRows<{ itbis: number }>((from, to) => supabase.from("invoices")
      .select("itbis")
      .eq("dealer_id", dealerId)
      .eq("status", "emitted")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS),
    readPaginatedRows<{ itbis_facturado: number; itbis_to_cost: number; itbis_proportionality: number; itbis_perceived: number; isr_perceived: number }>((from, to) => supabase.from("supplier_tax_documents")
      .select("itbis_facturado, itbis_to_cost, itbis_proportionality, itbis_perceived, isr_perceived")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("issue_date", startDate)
      .lt("issue_date", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS),
    readPaginatedRows<{ itbis_retained: number; isr_retention_type: number | null; isr_retained: number }>((from, to) => supabase.from("supplier_tax_document_payments")
      .select("itbis_retained, isr_retention_type, isr_retained")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .gte("paid_at", startDate)
      .lt("paid_at", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS),
    readPaginatedRows<{ itbis_retained: number }>((from, to) => supabase.from("amortizations")
      .select("itbis_retained")
      .eq("dealer_id", dealerId)
      .not("paid_at", "is", null)
      .gte("paid_at", startDate)
      .lt("paid_at", endDate)
      .order("id")
      .range(from, to), PAGE_SIZE, MAX_ROWS)
  ]);

  const round = (value: number) => Math.round(value * 100) / 100;
  const sum = <T,>(rows: T[], pick: (row: T) => number) => round(rows.reduce((total, row) => total + Number(pick(row)), 0));

  const isrByType = new Map<number, { tipo: number; count: number; total: number }>();
  for (const payment of payments) {
    if (!payment.isr_retention_type || Number(payment.isr_retained) <= 0) continue;
    const entry = isrByType.get(payment.isr_retention_type) ?? { tipo: payment.isr_retention_type, count: 0, total: 0 };
    entry.count += 1;
    entry.total = round(entry.total + Number(payment.isr_retained));
    isrByType.set(payment.isr_retention_type, entry);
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
          itbisVentas: sum(invoices, (row) => row.itbis),
          itbisComprasFacturado: sum(documents, (row) => row.itbis_facturado),
          itbisLlevadoAlCosto: sum(documents, (row) => row.itbis_to_cost),
          itbisProporcionalidad: sum(documents, (row) => row.itbis_proportionality),
          itbisPercibido: sum(documents, (row) => row.itbis_perceived),
          isrPercibido: sum(documents, (row) => row.isr_perceived),
          itbisRetenidoATerceros: sum(payments, (row) => row.itbis_retained),
          itbisRetenidoPorTerceros: sum(amortizations, (row) => row.itbis_retained),
          isrRetenidoATerceros: sum(payments, (row) => row.isr_retained),
          isrPorTipo: [...isrByType.values()].sort((a, b) => a.tipo - b.tipo)
        }}
      />
    </div>
  );
}
