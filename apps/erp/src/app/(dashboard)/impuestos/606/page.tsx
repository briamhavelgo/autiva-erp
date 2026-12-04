import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { redirect } from "next/navigation";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { Button } from "@autiva/ui/components";
import { fmtMoney } from "@/lib/format";
import { findPendingVehiclePurchases, type VehiclePurchaseOrderRow } from "@/lib/vehicle-purchase-606";
import { Ncf606Client } from "./606-client";

const VEHICLE_PURCHASE_SELECT = "id, po_no, supplier_id, dealer_invoice_no, subtotal, itbis, total, currency, suppliers(name, rnc), purchase_order_items(vehicles(id, dealer_invoice_no, acquired_at, make, model, year, vin))";

export default async function Ncf606Page() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const { data: documents, error: documentsError } = await supabase.from("supplier_tax_documents")
      .select("id, ncf, supplier_name, issue_date, currency, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip, ecf_status, record_status, source_mime, exchange_rate")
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

  const currencies = new Map((documents ?? []).map((document) => [document.id, document.currency]));

  return (
    <div className="space-y-5">
      <PageHeader title="Compras DGII · 606" description="Registra facturas de proveedor y prepara el archivo mensual de compras." createHref="/impuestos/606/new" createLabel="Registrar factura" />
      {pendingVehiclePurchases.length ? (
        <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
          <h2 className="text-sm font-semibold">Compras de vehículos sin comprobante 606</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Órdenes de inventario con proveedor y nº de factura que aún no tienen un 606 activo que las cubra. Ábrelas para registrar el comprobante con los datos precargados.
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
        role={session.profile.role}
        documents={(documents ?? []).map((document) => ({
          id: document.id,
          ncf: document.ncf,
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