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
    ["Millaje", `${vehicle.mileage.toLocaleString("es-DO")} km (~${Math.round(vehicle.mileage / 1.60934).toLocaleString("es-DO")} mi)`],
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
              {vehicle.cif_usd ? (
                <div>
                  <dt className="text-muted-foreground">CIF (USD)</dt>
                  <dd className="font-medium">{fmtMoney(vehicle.cif_usd, "USD")}</dd>
                </div>
              ) : null}
              {vehicle.cif_exchange_rate ? (
                <div>
                  <dt className="text-muted-foreground">Tasa Banco Central</dt>
                  <dd className="font-medium">RD$ {Number(vehicle.cif_exchange_rate).toFixed(4)}</dd>
                </div>
              ) : null}
              {vehicle.co2_g_km != null ? (
                <div>
                  <dt className="text-muted-foreground">Emisiones CO2</dt>
                  <dd className="font-medium">{vehicle.co2_g_km} g/km</dd>
                </div>
              ) : null}
            </dl>

            {(vehicle.placa_amount || vehicle.marbete_amount || vehicle.co2_amount) ? (
              <div className="mt-6 rounded-md border bg-muted/20 p-4">
                <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-3 tracking-wider">Tasas Regulatorias DGII</h4>
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-muted-foreground block">Primera Placa</span>
                    <b className="text-sm font-semibold">{fmtMoney(vehicle.placa_amount, "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Marbete</span>
                    <b className="text-sm font-semibold">{fmtMoney(vehicle.marbete_amount, "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Emisiones CO2</span>
                    <b className="text-sm font-semibold">{fmtMoney(vehicle.co2_amount, "DOP")}</b>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Total Tasas</span>
                    <b className="text-sm font-semibold text-primary">
                      {fmtMoney(
                        (Number(vehicle.placa_amount) || 0) + (Number(vehicle.marbete_amount) || 0) + (Number(vehicle.co2_amount) || 0),
                        "DOP"
                      )}
                    </b>
                  </div>
                </div>
              </div>
            ) : null}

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
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle>Costos directos acumulados</CardTitle>
            <Badge variant="outline" className="text-xs font-normal">
              {(costs ?? []).length} { (costs ?? []).length === 1 ? "registro" : "registros"}
            </Badge>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Concepto</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(costs ?? []).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="py-2.5 text-xs">
                      <div className="flex items-center gap-1.5 font-medium text-foreground">
                        <span>{c.type}</span>
                        {c.source_type && c.source_type !== "manual" ? (
                          <span className="rounded bg-muted px-1.5 py-0.2 text-[10px] font-normal text-muted-foreground">Auto</span>
                        ) : null}
                      </div>
                      {c.note ? <p className="text-[11px] text-muted-foreground truncate max-w-[200px]">{c.note}</p> : null}
                    </TableCell>
                    <TableCell className="py-2.5 text-right font-medium text-sm">
                      {fmtMoney(c.amount, c.currency)}
                    </TableCell>
                  </TableRow>
                ))}
                {!costs?.length ? (
                  <TableRow><TableCell colSpan={2} className="text-center py-4 text-muted-foreground text-xs">Sin costos registrados</TableCell></TableRow>
                ) : null}
              </TableBody>
            </Table>
            {totals.DOP || totals.USD ? (
              <div className="mt-3 space-y-1.5 border-t pt-3 text-sm">
                {totals.DOP ? (
                  <p className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Total acumulado DOP:</span>
                    <b className="text-foreground font-semibold">{fmtMoney(totals.DOP, "DOP")}</b>
                  </p>
                ) : null}
                {totals.USD ? (
                  <p className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Total acumulado USD:</span>
                    <b className="text-foreground font-semibold">{fmtMoney(totals.USD, "USD")}</b>
                  </p>
                ) : null}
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
