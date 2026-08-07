import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { SalesTable } from "./sales-table";

export default async function SalesPage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: orders } = await supabase
    .from("sale_orders")
    .select("id, order_no, status, sale_price, sale_currency, sale_date, customers(full_name), vehicles(make, model, year)")
    .order("created_at", { ascending: false })
    .limit(200);

  const rows = (orders ?? []).map((o) => ({
    id: o.id,
    order_no: o.order_no,
    status: o.status,
    sale_price: o.sale_price,
    sale_currency: o.sale_currency,
    sale_date: o.sale_date,
    customer_name: o.customers?.full_name ?? null,
    vehicle_label: o.vehicles ? `${o.vehicles.make} ${o.vehicles.model} ${o.vehicles.year ?? ""}` : "-"
  }));

  return (
    <div>
      <PageHeader title="Ventas" description="Órdenes de venta, contratos y facturación NCF" />
      <SalesTable data={rows} role={session.profile.role} />
    </div>
  );
}
