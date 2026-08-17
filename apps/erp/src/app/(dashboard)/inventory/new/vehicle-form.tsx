"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from "@autiva/ui/components";
import { createVehicleAction, type ActionResult } from "../actions";
import { getBancoCentralRateAction } from "@/lib/banco-central";
import { ImageUploader } from "@/components/image-uploader";
import { calcularImpuestosVehiculo, CO2_OPTIONS, getCo2OptionValue } from "@/lib/dgii-tax";
import { fmtMoney, fmtMoneyDecimal } from "@/lib/format";
import { CarFront, Calculator, CircleDollarSign, Image as ImageIcon } from "lucide-react";

const initialState: ActionResult = {};

type VehicleFormData = {
  id?: string; stock_no: string; vin: string; make: string; model: string; year: number | null;
  color: string | null; mileage: number; engine: string | null; transmission: string | null;
  status: string; source: string; lot_number: string | null; acquired_at: string | null;
  location: string | null; purchase_price: number | null; purchase_currency: string;
  cif_usd: number | null; cif_exchange_rate?: number | null; co2_g_km: number | null;
  placa_amount?: number | null; marbete_amount?: number | null; co2_amount?: number | null;
  list_price: number | null; list_currency: string; description: string | null; photos?: string[];
};

export function VehicleForm({ vehicle, editAction }: { vehicle?: VehicleFormData; editAction?: typeof createVehicleAction }) {
  const [state, action, pending] = useActionState(editAction ?? createVehicleAction, initialState);

  const [acquiredAt, setAcquiredAt] = useState(vehicle?.acquired_at ?? "");
  const [cifExchangeRate, setCifExchangeRate] = useState<number | undefined>(vehicle?.cif_exchange_rate ?? undefined);
  const [cifUsd, setCifUsd] = useState<number | undefined>(vehicle?.cif_usd ?? undefined);
  const [co2GPerKm, setCo2GPerKm] = useState<number | undefined>(vehicle?.co2_g_km ?? undefined);
  const [year, setYear] = useState<number | undefined>(vehicle?.year ?? undefined);
  const [listPrice, setListPrice] = useState<number | undefined>(vehicle?.list_price ?? undefined);
  const [listCurrency, setListCurrency] = useState<"DOP" | "USD">((vehicle?.list_currency as "DOP" | "USD") ?? "DOP");
  const [mileageUnit, setMileageUnit] = useState<"km" | "mi">("km");
  const [inputMileage, setInputMileage] = useState<number | string>(vehicle?.mileage ?? "");

  const handleUnitChange = (newUnit: "km" | "mi") => {
    if (newUnit === mileageUnit) return;
    const currentNum = Number(inputMileage) || 0;
    if (currentNum > 0) {
      if (newUnit === "mi") {
        setInputMileage(Math.round(currentNum / 1.60934));
      } else {
        setInputMileage(Math.round(currentNum * 1.60934));
      }
    }
    setMileageUnit(newUnit);
  };

  const rawNum = Number(inputMileage) || 0;
  const kmValue = mileageUnit === "mi" ? Math.round(rawNum * 1.60934) : rawNum;
  const miValue = mileageUnit === "km" ? Math.round(rawNum / 1.60934) : rawNum;

  const [rateLoading, startRateTransition] = useTransition();
  const [rateMessage, setRateMessage] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const handleAcquiredAtChange = (newDate: string) => {
    setAcquiredAt(newDate);
    if (!newDate) {
      setRateMessage(null);
      return;
    }

    startRateTransition(async () => {
      setRateMessage(null);
      const res = await getBancoCentralRateAction(newDate);
      if (res.error) {
        setRateMessage({ type: "error", text: res.error });
      } else if (res.rate) {
        setCifExchangeRate(res.rate);
        const note = res.effectiveDate
          ? `Tasa Banco Central (día anterior: ${res.effectiveDate}): RD$ ${res.rate.toFixed(4)}`
          : `Tasa Banco Central: RD$ ${res.rate.toFixed(4)}`;
        setRateMessage({ type: "success", text: note });
      }
    });
  };

  const handleRefreshRate = () => {
    if (!acquiredAt) {
      setRateMessage({ type: "info", text: "Ingresa primero la fecha de adquisición para consultar la tasa." });
      return;
    }
    handleAcquiredAtChange(acquiredAt);
  };

  const impuestos = useMemo(
    () =>
      calcularImpuestosVehiculo({
        cifUsd: cifUsd ?? 0,
        tasaCambio: cifExchangeRate ?? 0,
        co2GPerKm: co2GPerKm ?? 0,
        anioFabricacion: year ?? 0,
        precioLista: listPrice ?? 0,
        monedaLista: listCurrency
      }),
    [cifUsd, cifExchangeRate, co2GPerKm, year, listPrice, listCurrency]
  );

  return (
    <form action={action} className="space-y-6">
      {vehicle?.id ? <input type="hidden" name="vehicle_id" value={vehicle.id} /> : null}
      <input type="hidden" name="placa_amount" value={impuestos.placa} />
      <input type="hidden" name="marbete_amount" value={impuestos.marbete} />
      <input type="hidden" name="co2_amount" value={impuestos.co2} />

      {/* SECCIÓN 1: IDENTIFICACIÓN Y FICHA TÉCNICA */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <CarFront className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">1. Identificación y Ficha Técnica</CardTitle>
              <CardDescription>Datos clave del vehículo, chasis y especificaciones mecánicas.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="stock_no">Stock *</Label>
            <Input id="stock_no" name="stock_no" placeholder="A-0004" defaultValue={vehicle?.stock_no} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="vin">VIN *</Label>
            <Input id="vin" name="vin" placeholder="1HGCM82633A004352" maxLength={17} defaultValue={vehicle?.vin} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="make">Marca *</Label>
            <Input id="make" name="make" placeholder="Toyota" defaultValue={vehicle?.make} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="model">Modelo *</Label>
            <Input id="model" name="model" placeholder="Corolla" defaultValue={vehicle?.model} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="year">Año de fabricación *</Label>
            <Input
              id="year"
              name="year"
              type="number"
              min={1900}
              max={2100}
              value={year ?? ""}
              onChange={(e) => setYear(e.target.value ? Number(e.target.value) : undefined)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="color">Color</Label>
            <Input id="color" name="color" defaultValue={vehicle?.color ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="mileage-input">Millaje *</Label>
            <div className="flex gap-2">
              <Input
                id="mileage-input"
                type="number"
                min={0}
                placeholder={mileageUnit === "mi" ? "Ej. 45000" : "Ej. 72000"}
                value={inputMileage}
                onChange={(e) => setInputMileage(e.target.value === "" ? "" : Number(e.target.value))}
                className="flex-1"
                required
              />
              <Select value={mileageUnit} onValueChange={(val) => handleUnitChange(val as "km" | "mi")}>
                <SelectTrigger className="w-28 shrink-0">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="km">km</SelectItem>
                  <SelectItem value="mi">Millas (mi)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <input type="hidden" name="mileage" value={kmValue} />
            {rawNum > 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {mileageUnit === "mi"
                  ? `≈ ${kmValue.toLocaleString("es-DO")} km (se guardará en kilómetros)`
                  : `≈ ${miValue.toLocaleString("es-DO")} mi`}
              </span>
            ) : null}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="engine">Motor</Label>
            <Input id="engine" name="engine" placeholder="2.0 L" defaultValue={vehicle?.engine ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="transmission">Transmisión</Label>
            <Input id="transmission" name="transmission" placeholder="Automática" defaultValue={vehicle?.transmission ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="status">Estado</Label>
            <Select name="status" defaultValue={vehicle?.status ?? "available"}>
              <SelectTrigger><SelectValue placeholder="Estado" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="in_transit">En tránsito</SelectItem>
                <SelectItem value="in_stock">En stock</SelectItem>
                <SelectItem value="available">Disponible</SelectItem>
                <SelectItem value="reserved">Reservado</SelectItem>
                <SelectItem value="in_repair">En taller</SelectItem>
                <SelectItem value="consigned">Consignado</SelectItem>
                <SelectItem value="in_auction">En subasta</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="source">Origen</Label>
            <Select name="source" defaultValue={vehicle?.source ?? "purchase"}>
              <SelectTrigger><SelectValue placeholder="Origen" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="purchase">Compra directa</SelectItem>
                <SelectItem value="auction_copart">Subasta Copart</SelectItem>
                <SelectItem value="auction_manheim">Subasta Manheim</SelectItem>
                <SelectItem value="consignment">Consignación</SelectItem>
                <SelectItem value="trade_in">Canje (trade-in)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="lot_number">Lote (subasta)</Label>
            <Input id="lot_number" name="lot_number" placeholder="39201764" defaultValue={vehicle?.lot_number ?? ""} />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="location">Ubicación</Label>
            <Input id="location" name="location" placeholder="Patio principal" defaultValue={vehicle?.location ?? ""} />
          </div>
        </CardContent>
      </Card>

      {/* SECCIÓN 2: IMPORTACIÓN Y TASAS DGII */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-info/10 text-info">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">2. Importación y Tasas DGII</CardTitle>
              <CardDescription>Cálculo automático de Primera Placa (17% CIF), Marbete y Emisiones CO2.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="acquired_at">Fecha de adquisición *</Label>
              <Input
                id="acquired_at"
                name="acquired_at"
                type="date"
                value={acquiredAt}
                onChange={(e) => handleAcquiredAtChange(e.target.value)}
                required
              />
              {rateLoading ? (
                <p className="text-xs text-muted-foreground animate-pulse">Consultando tasa del Banco Central…</p>
              ) : rateMessage ? (
                <p className={`text-xs ${rateMessage.type === "error" ? "text-destructive" : rateMessage.type === "success" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                  {rateMessage.text}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">La tasa de cambio del Banco Central se consulta automáticamente.</p>
              )}
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cif_exchange_rate">Tasa de cambio Banco Central (USD→DOP) *</Label>
              <div className="flex gap-2">
                <Input
                  id="cif_exchange_rate"
                  name="cif_exchange_rate"
                  type="number"
                  min={0.01}
                  step="0.0001"
                  placeholder="Ej. 60.2500"
                  value={cifExchangeRate ?? ""}
                  onChange={(e) => setCifExchangeRate(e.target.value ? Number(e.target.value) : undefined)}
                  required
                />
                <Button type="button" variant="outline" size="sm" onClick={handleRefreshRate} disabled={rateLoading}>
                  {rateLoading ? "…" : "Tasa BC"}
                </Button>
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="cif_usd">CIF (USD) *</Label>
              <Input
                id="cif_usd"
                name="cif_usd"
                type="number"
                min={0}
                step="0.01"
                placeholder="Costo + seguro + flete (aduana)"
                value={cifUsd ?? ""}
                onChange={(e) => setCifUsd(e.target.value ? Number(e.target.value) : undefined)}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="co2_g_km">Emisiones de CO2 *</Label>
              <Select
                name="co2_g_km"
                defaultValue={getCo2OptionValue(co2GPerKm)}
                onValueChange={(val) => setCo2GPerKm(Number(val))}
              >
                <SelectTrigger id="co2_g_km"><SelectValue placeholder="Selecciona escala de emisiones CO2" /></SelectTrigger>
                <SelectContent>
                  {CO2_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Tarjeta de cálculo en vivo de impuestos de importación DGII */}
          <div className="rounded-lg border bg-muted/20 p-4 text-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between border-b pb-2">
              <h4 className="font-semibold text-foreground">Desglose de Importación y Tasas DGII</h4>
              <span className="text-xs text-muted-foreground">
                {cifExchangeRate && cifUsd ? `CIF: US$ ${fmtMoneyDecimal(cifUsd, "USD")} × ${cifExchangeRate.toFixed(4)} = RD$ ${fmtMoneyDecimal(impuestos.cifDop, "DOP")}` : "Completa CIF y Tasa"}
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-md border bg-background/80 p-3 shadow-2xs">
                <span className="text-xs text-muted-foreground block">Primera Placa (17% CIF)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.placa, "DOP")}</b>
              </div>
              <div className="rounded-md border bg-background/80 p-3 shadow-2xs">
                <span className="text-xs text-muted-foreground block">Marbete ({year && (new Date().getFullYear() - year <= 5) ? "≤5 años" : ">5 años"})</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.marbete, "DOP")}</b>
              </div>
              <div className="rounded-md border bg-background/80 p-3 shadow-2xs">
                <span className="text-xs text-muted-foreground block">Emisiones CO2 ({Math.round(impuestos.pctCo2 * 100)}%)</span>
                <b className="text-base text-foreground">{fmtMoneyDecimal(impuestos.co2, "DOP")}</b>
              </div>
              <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
                <span className="text-xs font-medium text-primary block">Total Tasas DGII</span>
                <b className="text-base text-primary">
                  {listCurrency === "USD" ? fmtMoneyDecimal(impuestos.totalTasasMoneda, "USD") : fmtMoneyDecimal(impuestos.totalTasasDop, "DOP")}
                </b>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 border-t pt-3 text-xs">
              <div>
                <span className="text-muted-foreground block">Precio de Lista (Público):</span>
                <b className="text-sm text-foreground">{fmtMoney(listPrice ?? 0, listCurrency)}</b>
              </div>
              <div>
                <span className="text-muted-foreground block">Precio de Venta Limpio (con ITBIS):</span>
                <b className="text-sm text-emerald-600 dark:text-emerald-400">{fmtMoney(impuestos.precioLimpioConItbis, listCurrency)}</b>
                <span className="text-[11px] text-muted-foreground block">(= Precio Lista − Tasas DGII)</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Base Imponible / ITBIS (18%):</span>
                <b className="text-sm text-foreground">
                  {fmtMoney(impuestos.baseImponibleSinItbis, listCurrency)} + {fmtMoney(impuestos.itbisVehiculo, listCurrency)}
                </b>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* SECCIÓN 3: PRECIOS, COMERCIALIZACIÓN Y MULTIMEDIA */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CircleDollarSign className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-semibold">3. Costos, Precios y Multimedia</CardTitle>
              <CardDescription>Costo de compra, precio de venta sugerido al público y fotografías.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="purchase_price">Costo de compra</Label>
              <Input id="purchase_price" name="purchase_price" type="number" min={0} step="0.01" defaultValue={vehicle?.purchase_price ?? undefined} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="purchase_currency">Moneda de compra</Label>
              <Select name="purchase_currency" defaultValue={vehicle?.purchase_currency ?? "USD"}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DOP">DOP</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="list_price">Precio de lista (Público final) *</Label>
              <Input
                id="list_price"
                name="list_price"
                type="number"
                min={0}
                step="0.01"
                value={listPrice ?? ""}
                onChange={(e) => setListPrice(e.target.value ? Number(e.target.value) : undefined)}
                required
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="list_currency">Moneda de lista</Label>
              <Select
                name="list_currency"
                value={listCurrency}
                onValueChange={(v) => setListCurrency(v as "DOP" | "USD")}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DOP">DOP</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t">
            <Label className="flex items-center gap-1.5 font-medium">
              <ImageIcon className="h-4 w-4 text-muted-foreground" />
              Galería de Fotos del Vehículo
            </Label>
            <ImageUploader existingPhotos={vehicle?.photos} maxPhotos={5} />
          </div>

          <div className="grid gap-2 pt-2 border-t">
            <Label htmlFor="description">Descripción / Observaciones Adicionales</Label>
            <Textarea id="description" name="description" rows={3} placeholder="Condición del vehículo, equipamiento extra, detalles de carrocería..." defaultValue={vehicle?.description ?? ""} />
          </div>
        </CardContent>
      </Card>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : vehicle ? "Actualizar vehículo" : "Guardar vehículo"}</Button>
        {!vehicle ? <Button type="reset" variant="outline">Limpiar</Button> : null}
      </div>
    </form>
  );
}
