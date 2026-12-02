import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canEditModule } from "@/lib/permissions";
import { SupplierTaxDocumentForm } from "../../../impuestos/606/new/supplier-tax-document-form";

export default async function NewExpenseInvoicePage() {
  const session = await requireActiveDealer();
  const dealerId = session.dealer?.id;
  if (!dealerId) redirect("/setup");
  if (!canEditModule(session.profile.role, "finance") || !canEditModule(session.profile.role, "ncf")) redirect("/unauthorized");
  const supabase = await createSupabaseServerClient();

  const [suppliersResult, accountsResult] = await Promise.all([
    supabase.from("suppliers").select("id, name, rnc, document_type, payment_terms_days, default_expense_type, itbis_retention_pct, isr_retention_type").eq("dealer_id", dealerId).eq("is_active", true).order("name").limit(500),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("type", "expense")
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code")
      .limit(500)
  ]);
  if (suppliersResult.error || accountsResult.error) throw new Error("No se pudieron cargar proveedores y cuentas de gasto.");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Nueva factura de gasto"
        description="Registra el comprobante del proveedor: queda en el 606, en Cuentas por pagar y en el libro diario."
        backHref="/finance/expenses"
        backLabel="Facturas de gasto"
      />
      <SupplierTaxDocumentForm
        suppliers={suppliersResult.data ?? []}
        purchaseOrders={[]}
        expense={{ accounts: accountsResult.data ?? [] }}
      />
    </div>
  );
}
