import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { Button } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { findPendingVehiclePurchases, type VehiclePurchaseOrderRow } from "@/lib/vehicle-purchase-606";
import { parseListPeriod, RECENT_DOCUMENTS_LIMIT, recentListNotice, type ListPeriodRange } from "@/lib/document-list-period";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { Ncf606Client } from "./606-client";

const VEHICLE_PURCHASE_SELECT = "id, po_no, supplier_id, dealer_invoice_no, subtotal, itbis, total, currency, suppliers(name, rnc), purchase_order_items(vehicles(id, dealer_invoice_no, acquired_at, make, model, year, vin))";

const DOCUMENT_COLUMNS = "id, ncf, document_kind, modified_ncf, supplier_name, issue_date, currency, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip, ecf_status, record_status, source_mime, exchange_rate";

async function readPeriodDocuments(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, dealerId: string, range: ListPeriodRange) {
  return readPaginatedRows((from, to) => supabase.from("supplier_tax_documents")
    .select(DOCUMENT_COLUMNS)
    .eq("dealer_id", dealerId)
    .gte("issue_date", range.from)
    .lt("issue_date", range.to)
    .order("issue_date", { ascending: false })
    .order("id", { ascending: true })
    .range(from, to));
}

export default async function Ncf606Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.supplier_tax_documents")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();
  const listPeriod = parseListPeriod((await searchParams).period);

  // Con período se leen todas las facturas emitidas ese mes; sin período, las más recientes y el total para avisar.
  let documents: Awaited<ReturnType<typeof readPeriodDocuments>>;
  let totalDocuments: number;
  if (listPeriod) {
    documents = await readPeriodDocuments(supabase, dealerId, listPeriod);
    totalDocuments = documents.length;
  } else {
    const { data, count, error } = await supabase.from("supplier_tax_documents")
      .select(DOCUMENT_COLUMNS, { count: "exact" })
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .order("id", { ascending: true })
      .limit(RECENT_DOCUMENTS_LIMIT);
    if (error) throw new Error("No se pudieron cargar las facturas de proveedor.");
    documents = data ?? [];
    totalDocuments = count ?? documents.length;
  }

  const ids = documents.map((document) => document.id);
  // Los identificadores van en la URL: se consultan por tandas para no pasar su límite de longitud.
  const paymentGroups = await Promise.all(splitIntoChunks(ids, 100).map((chunk) => supabase.from("supplier_tax_document_payments")
    .select("id, document_id, payment_id, paid_at, amount_paid, itbis_retained, isr_retained, record_status, void_reason")
    .eq("dealer_id", dealerId)
    .in("document_id", chunk)
    .order("paid_at", { ascending: false })));
  if (paymentGroups.some((group) => group.error)) throw new Error("No se pudieron cargar los pagos fiscales.");
  const payments = paymentGroups.flatMap((group) => group.data ?? []).sort((a, b) => b.paid_at.localeCompare(a.paid_at));

  const { data: reports, error: reportsError } = await supabase.from("supplier_tax_606_reports")
    .select("id, period, format_version, sha256, record_count, generated_at, prevalidation_status, prevalidation_notes, prevalidated_at, submission_status, ofv_reference, submission_notes, submitted_at, receipt_file_path")
    .eq("dealer_id", dealerId)
    .order("generated_at", { ascending: false })
    .limit(25);
  if (reportsError) throw new Error("No se pudo cargar el historial del 606.");

  const admin = createSupabaseAdminClient();
  const [vehicleOrdersResult, activeDocumentsResult] = await Promise.all([
    admin.from("purchase_orders").select(VEHICLE_PURCHASE_SELECT).eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(100),
    supabase.from("supplier_tax_documents").select("purchase_order_id, ncf, supplier_id").eq("dealer_id", dealerId).eq("record_status", "active").limit(500)
  ]);
  if (vehicleOrdersResult.error || activeDocumentsResult.error) throw new Error("No se pudieron cargar las compras de vehículos.");
  const pendingVehiclePurchases = findPendingVehiclePurchases(
    (vehicleOrdersResult.data ?? []) as unknown as VehiclePurchaseOrderRow[],
    activeDocumentsResult.data ?? []
  );

  const currencies = new Map(documents.map((document) => [document.id, document.currency]));

  return (
    <div className="space-y-5">
      <PageHeader title="Compras DGII · 606" description="Consulta los comprobantes y prepara el archivo mensual de compras." createHref="/finance/expenses/new" createLabel="Registrar factura de gasto" />
      {pendingVehiclePurchases.length ? (
        <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
          <h2 className="text-sm font-semibold">Compras de vehículos sin comprobante 606</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Son compras pendientes de comprobante, no ventas: estas órdenes de inventario tienen proveedor y nº de factura pero aún no un 606 activo que las cubra, y nunca forman parte del 607. Ábrelas para registrar el comprobante con los datos precargados.
          </p>
          <ul className="mt-3 space-y-2">
            {pendingVehiclePurchases.map((purchase) => (
              <li key={purchase.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-background p-2 text-sm">
                <span className="min-w-0">
                  {purchase.po_no} · {purchase.vehicleLabel} · {purchase.supplierName} · {fmtMoney(purchase.total, purchase.currency)}
                </span>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/impuestos/606/new?purchase_order=${purchase.id}`}>Registrar el 606</Link>
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <Ncf606Client
        listPeriod={listPeriod?.period ?? ""}
        listNotice={listPeriod ? null : recentListNotice(documents.length, totalDocuments)}
        documents={documents.map((document) => ({
          id: document.id,
          ncf: document.ncf,
          kind: document.document_kind,
          modified_ncf: document.modified_ncf,
          supplier_name: document.supplier_name,
          issue_date: document.issue_date,
          currency: document.currency,
          // Total de la factura: es el mismo importe de su cuenta por pagar y de su asiento.
          total: Number(document.amount_goods) + Number(document.amount_services) + Number(document.itbis_facturado)
            + Number(document.isc) + Number(document.other_taxes) + Number(document.legal_tip),
          ecf_status: document.ecf_status,
          record_status: document.record_status,
          source_mime: document.source_mime,
          exchange_rate: Number(document.exchange_rate)
        }))}
        payments={payments.map((payment) => ({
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
