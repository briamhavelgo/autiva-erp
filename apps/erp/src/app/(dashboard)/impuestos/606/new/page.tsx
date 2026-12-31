import { redirect } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { PageHeader } from "@/components/page-header";
import {
  buildVehiclePurchasePrefill,
  findPendingVehiclePurchases,
  type VehiclePurchaseOrderRow
} from "@/lib/vehicle-purchase-606";
import { SupplierTaxDocumentForm } from "./supplier-tax-document-form";

const VEHICLE_PURCHASE_SELECT = "id, po_no, supplier_id, dealer_invoice_no, subtotal, itbis, total, currency, suppliers(name, rnc), purchase_order_items(vehicles(id, dealer_invoice_no, acquired_at, make, model, year, vin))";

export default async function NewSupplierTaxDocumentPage({ searchParams }: { searchParams: Promise<{ purchase_order?: string }> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!permissions.has("ncf.supplier_tax_documents")) redirect("/unauthorized");
  const { purchase_order: prefillOrderId } = await searchParams;
  if (!prefillOrderId) redirect("/finance/expenses/new");
  const supabase = await createSupabaseServerClient();

  const [suppliersResult, ordersResult, vehicleOrdersResult, documentsResult] = await Promise.all([
    supabase.from("suppliers").select("id, name, rnc, document_type, payment_terms_days, default_expense_type, itbis_retention_pct, isr_retention_type").eq("dealer_id", dealerId).eq("is_active", true).order("name").limit(500),
    supabase.from("purchase_orders").select("id, po_no").eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(100),
    // `vehicles.dealer_invoice_no` no tiene SELECT para `authenticated` (la tabla usa permisos por columna): con el cliente de
    // sesión esta consulta falla y la página no carga. Se lee con el cliente de servidor, igual que la lista del 606, después de
    // comprobar el permiso del módulo y filtrando por el dealer.
    createSupabaseAdminClient().from("purchase_orders").select(VEHICLE_PURCHASE_SELECT).eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(100),
    supabase.from("supplier_tax_documents").select("purchase_order_id, ncf, supplier_id").eq("dealer_id", dealerId).eq("record_status", "active").limit(500)
  ]);
  if (suppliersResult.error || ordersResult.error || vehicleOrdersResult.error || documentsResult.error) {
    throw new Error("No se pudieron cargar proveedores y órdenes de compra.");
  }

  const vehicleOrders = (vehicleOrdersResult.data ?? []) as unknown as VehiclePurchaseOrderRow[];
  const pendingPurchases = findPendingVehiclePurchases(vehicleOrders, documentsResult.data ?? []);
  const prefillOrder = prefillOrderId ? vehicleOrders.find((order) => order.id === prefillOrderId) ?? null : null;
  if (!prefillOrder) redirect("/impuestos/606");
  const prefill = buildVehiclePurchasePrefill(prefillOrder);

  return (
    <div className="space-y-6">
      <PageHeader title="Registrar factura de proveedor" description="Guarda el comprobante fuente y el desglose requerido para preparar el 606." />
      <SupplierTaxDocumentForm
        key={prefill?.purchaseOrderId ?? "blank"}
        suppliers={suppliersResult.data ?? []}
        purchaseOrders={ordersResult.data ?? []}
        prefill={prefill}
        pendingPurchases={prefill ? [] : pendingPurchases.slice(0, 12)}
      />
    </div>
  );
}
