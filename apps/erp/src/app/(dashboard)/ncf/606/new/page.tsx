import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canEditModule } from "@/lib/permissions";
import { PageHeader } from "@/components/page-header";
import { SupplierTaxDocumentForm } from "./supplier-tax-document-form";

export default async function NewSupplierTaxDocumentPage() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const [{ data: suppliers, error: suppliersError }, { data: purchaseOrders, error: ordersError }] = await Promise.all([
    supabase.from("suppliers").select("id, name, rnc").eq("dealer_id", dealerId).order("name").limit(500),
    supabase.from("purchase_orders").select("id, po_no").eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(100)
  ]);
  if (suppliersError || ordersError) throw new Error("No se pudieron cargar proveedores y órdenes de compra.");

  return (
    <div className="space-y-6">
      <PageHeader title="Registrar factura de proveedor" description="Guarda el comprobante fuente y el desglose requerido para preparar el 606." />
      <SupplierTaxDocumentForm suppliers={suppliers ?? []} purchaseOrders={purchaseOrders ?? []} />
    </div>
  );
}