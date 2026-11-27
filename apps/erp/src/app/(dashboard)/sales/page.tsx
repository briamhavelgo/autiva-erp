import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { SalesTable } from "./sales-table";

export default async function SalesPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const searchParams = await props.searchParams;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const page = Number(searchParams?.page) || 1;
  const size = Number(searchParams?.size) || 10;
  const query = searchParams?.q ? String(searchParams.q).trim() : null;

  let queryBuilder = supabase
    .from("sale_orders")
    .select("id, order_no, status, sale_price, subtotal, itbis, total, sale_currency, sale_date, customers!sale_orders_same_dealer_customer_fkey(full_name), vehicles!sale_orders_same_dealer_vehicle_fkey(make, model, year)", { count: "exact" });

  if (query) {
    queryBuilder = queryBuilder.or(`order_no.ilike.%${query}%`);
  }

  const { data: orders, count } = await queryBuilder
    .order("created_at", { ascending: false })
    .range((page - 1) * size, page * size - 1);

  const rows = (orders ?? []).map((o) => ({
    id: o.id,
    order_no: o.order_no,
    status: o.status,
    sale_price: o.sale_price,
    subtotal: o.subtotal,
    itbis: o.itbis,
    total: o.total || o.sale_price,
    sale_currency: o.sale_currency,
    sale_date: o.sale_date,
    customer_name: o.customers?.full_name ?? null,
    vehicle_label: o.vehicles ? `${o.vehicles.make} ${o.vehicles.model} ${o.vehicles.year ?? ""}` : "-"
  }));

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PageHeader title="Ventas" description="Órdenes de venta, contratos y facturación NCF" />
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/sales/reservations">Reservas para dealers</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/sales/referrals">Referidos</Link>
          </Button>
        </div>
      </div>
      <SalesTable data={rows} role={session.profile.role} totalCount={count ?? 0} />
    </div>
  );
}
