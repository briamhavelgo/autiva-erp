import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import Link from "next/link";
import { PageHeader, EmptyState } from "@/components/page-header";
import { fmtMoney, VEHICLE_STATUS_LABELS } from "@/lib/format";

export default async function InventoryPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: vehicles } = await supabase
    .from("vehicles")
    .select("id, stock_no, vin, make, model, year, color, mileage, status, list_price, list_currency")
    .order("created_at", { ascending: false })
    .limit(200);

  const statusColor: Record<string, string> = {
    available: "success",
    in_stock: "default",
    in_transit: "warning",
    reserved: "warning",
    in_repair: "warning",
    sold: "secondary",
    consigned: "brand",
    in_auction: "brand",
    lost: "destructive"
  };

  return (
    <div>
      <PageHeader title="Inventario" description="Vehículos, ficha técnica, costos y conduces" createHref="/inventory/new" createLabel="Nuevo vehículo" />

      {!vehicles?.length ? (
        <EmptyState title="Sin vehículos" description="Registra tu primer vehículo para comenzar." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Stock</TableHead>
              <TableHead>Vehículo</TableHead>
              <TableHead>VIN</TableHead>
              <TableHead>Millaje</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead className="text-right">Precio lista</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vehicles.map((v) => (
              <TableRow key={v.id}>
                <TableCell className="font-medium">
                  <Link href={`/inventory/${v.id}`} className="hover:underline">{v.stock_no}</Link>
                </TableCell>
                <TableCell>
                  {v.make} {v.model} {v.year}
                  {v.color ? <span className="text-muted-foreground"> · {v.color}</span> : null}
                </TableCell>
                <TableCell className="font-mono text-xs">{v.vin}</TableCell>
                <TableCell>{v.mileage.toLocaleString("es-DO")} km</TableCell>
                <TableCell>
                  <Badge variant={(statusColor[v.status] ?? "outline") as never}>{VEHICLE_STATUS_LABELS[v.status] ?? v.status}</Badge>
                </TableCell>
                <TableCell className="text-right">{fmtMoney(v.list_price, v.list_currency)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}
