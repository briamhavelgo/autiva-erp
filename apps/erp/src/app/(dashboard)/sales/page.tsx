import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import Link from "next/link";
import { PageHeader, EmptyState } from "@/components/page-header";
import { fmtMoney, fmtDate, ORDER_STATUS_LABELS } from "@/lib/format";

export default async function SalesPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: orders } = await supabase
    .from("sale_orders")
    .select("id, order_no, status, sale_price, sale_currency, sale_date, customers(full_name), vehicles(make, model, year)")
    .order("created_at", { ascending: false })
    .limit(200);

  const statusColor: Record<string, string> = {
    draft: "outline",
    confirmed: "brand",
    invoiced: "warning",
    delivered: "success",
    cancelled: "destructive"
  };

  return (
    <div>
      <PageHeader title="Ventas" description="Órdenes de venta, contratos y facturación NCF" createHref="/sales/new" createLabel="Nueva orden" />

      {!orders?.length ? (
        <EmptyState title="Sin órdenes de venta" description="Crea tu primera orden de venta." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Orden</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Vehículo</TableHead>
              <TableHead>Fecha</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.map((o) => (
              <TableRow key={o.id}>
                <TableCell className="font-medium">
                  <Link href={`/sales/${o.id}`} className="hover:underline">{o.order_no}</Link>
                </TableCell>
                <TableCell>{o.customers?.full_name ?? "-"}</TableCell>
                <TableCell>
                  {o.vehicles ? `${o.vehicles.make} ${o.vehicles.model} ${o.vehicles.year ?? ""}` : "-"}
                </TableCell>
                <TableCell>{fmtDate(o.sale_date)}</TableCell>
                <TableCell className="text-right">{fmtMoney(o.sale_price, o.sale_currency)}</TableCell>
                <TableCell>
                  <Badge variant={(statusColor[o.status] ?? "outline") as never}>{ORDER_STATUS_LABELS[o.status] ?? o.status}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
