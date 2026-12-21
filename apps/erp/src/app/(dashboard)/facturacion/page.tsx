import { requireActiveDealer } from "@autiva/auth";
import { getPermissions } from "@/lib/user-permissions";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { FacturacionClient } from "./facturacion-client";

export default async function FacturacionPage() {
  await requireActiveDealer();
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();

  const { data: invoices } = await supabase
    .from("invoices")
    .select("*")
    .order("issue_date", { ascending: false })
    .limit(100);

  return (
    <div>
      <PageHeader
        title="Facturación"
        description="Facturas de venta emitidas y el detalle de cada una"
      />
      <FacturacionClient
        canOpenSales={permissions.has("sales.view")}
        invoices={(invoices ?? []).map((i) => ({ id: i.id, invoice_no: i.invoice_no, ncf: i.ncf, customer_name: i.customer_name, issue_date: i.issue_date, total: i.total, currency: i.currency, status: i.status }))}
      />
    </div>
  );
}
