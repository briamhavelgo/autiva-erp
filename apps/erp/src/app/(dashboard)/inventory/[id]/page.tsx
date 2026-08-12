import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { fmtMoney, fmtDate, VEHICLE_STATUS_LABELS } from "@/lib/format";
import { VehicleActions, ExitsTable } from "./vehicle-actions";
import { VehiclePhotosGallery } from "./vehicle-photos-gallery";

export default async function VehicleDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: vehicle } = await supabase.from("vehicles").select("*").eq("id", id).maybeSingle();
  if (!vehicle) notFound();

  const [{ data: costs }, { data: exits }] = await Promise.all([
    supabase.from("vehicle_costs").select("*").eq("vehicle_id", id).order("date", { ascending: false }),
    supabase.from("vehicle_exits").select("id, reason, customer_name, out_at, returned_at").eq("vehicle_id", id).order("out_at", { ascending: false })
  ]);

  const totals = (costs ?? []).reduce(
    (acc, c) => {
      acc[c.currency] = (acc[c.currency] ?? 0) + Number(c.amount);
      return acc;
    },
    {} as Record<string, number>
  );

  const spec: [string, string | null][] = [
    ["VIN", vehicle.vin],
    ["Año", vehicle.year ? String(vehicle.year) : null],
    ["Color", vehicle.color],
    ["Motor", vehicle.engine],
    ["Transmisión", vehicle.transmission],
    ["Millaje", `${vehicle.mileage.toLocaleString("es-DO")} km`],
    ["Origen", vehicle.source],
    ["Lote", vehicle.lot_number],
    ["Ubicación", vehicle.location],
    ["Adquirido", vehicle.acquired_at ? fmtDate(vehicle.acquired_at) : null]
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">
          {vehicle.make} {vehicle.model} {vehicle.year}
        </h1>
        <p className="text-sm text-muted-foreground">
          Stock {vehicle.stock_no} · <span className="font-mono">{vehicle.vin}</span>
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center justify-between">
              Ficha técnica
              <Badge>{VEHICLE_STATUS_LABELS[vehicle.status] ?? vehicle.status}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
              {spec.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="font-medium">{v ?? "-"}</dd>
                </div>
              ))}
              <div>
                <dt className="text-muted-foreground">Precio lista</dt>
                <dd className="font-medium">{fmtMoney(vehicle.list_price, vehicle.list_currency)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Costo compra</dt>
                <dd className="font-medium">{fmtMoney(vehicle.purchase_price, vehicle.purchase_currency)}</dd>
              </div>
            </dl>
            {vehicle.description ? <p className="mt-4 text-sm text-muted-foreground">{vehicle.description}</p> : null}
          </CardContent>
        </Card>

        <VehiclePhotosGallery vehicleId={vehicle.id} photos={vehicle.photos ?? []} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <VehicleActions vehicle={{ id: vehicle.id, status: vehicle.status }} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Costos directos</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(costs ?? []).slice(0, 8).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="text-xs">{c.type}</TableCell>
                    <TableCell className="text-right">{fmtMoney(c.amount, c.currency)}</TableCell>
                  </TableRow>
                ))}
                {!costs?.length ? (
                  <TableRow><TableCell colSpan={2} className="text-muted-foreground">Sin costos</TableCell></TableRow>
                ) : null}
              </TableBody>
            </Table>
            {totals.DOP || totals.USD ? (
              <div className="mt-3 space-y-1 border-t pt-3 text-sm">
                {totals.DOP ? <p className="flex justify-between"><span>Costo total DOP</span><b>{fmtMoney(totals.DOP, "DOP")}</b></p> : null}
                {totals.USD ? <p className="flex justify-between"><span>Costo total USD</span><b>{fmtMoney(totals.USD, "USD")}</b></p> : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Conduces de salida</CardTitle>
        </CardHeader>
        <CardContent>
          <ExitsTable exits={exits ?? []} vehicleId={vehicle.id} />
        </CardContent>
      </Card>
    </div>
  );
}
