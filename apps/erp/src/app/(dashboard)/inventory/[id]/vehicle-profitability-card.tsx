"use client";

import { useState, useEffect } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@autiva/ui/components";
import { fmtMoneyDecimal } from "@/lib/format";
import {
  TrendingUp,
  TrendingDown,
  Pencil,
  Check,
  Loader2,
  Calculator,
  Info
} from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { updateVehicleListPriceAction } from "../actions";
import { calcularRentabilidadVehiculo } from "@/lib/dgii-tax";
import { HelpLabel } from "@/components/help-label";

export interface StoredTaxItem {
  amount: number | null | undefined;
  currency: "DOP" | "USD";
}

export interface VehicleProfitabilityCardProps {
  vehicleId: string;
  source: string;
  initialListPrice: number;
  listCurrency: "DOP" | "USD";
  precioCompra: number;
  monedaCompra: "DOP" | "USD";
  tasaCambio?: number | null;
  cifUsd?: number | null;
  co2GPerKm?: number | null;
  tasas: {
    placa: StoredTaxItem;
    marbete: StoredTaxItem;
    co2: StoredTaxItem;
  };
  costosRegistrados?: Array<{
    id?: string;
    amount: number | null | undefined;
    currency: "DOP" | "USD";
    type?: string;
    source_type?: string | null;
    note?: string | null;
  }>;
}

export function VehicleProfitabilityCard({
  vehicleId,
  source,
  initialListPrice,
  listCurrency,
  precioCompra,
  monedaCompra,
  tasaCambio,
  cifUsd,
  tasas,
  costosRegistrados
}: VehicleProfitabilityCardProps) {
  const [open, setOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [priceInput, setPriceInput] = useState(String(initialListPrice || 0));
  const [currencyInput, setCurrencyInput] = useState<"DOP" | "USD">(listCurrency);

  const { state, submit, pending } = useToastAction(updateVehicleListPriceAction);

  useEffect(() => {
    setPriceInput(String(initialListPrice || 0));
    setCurrencyInput(listCurrency);
  }, [initialListPrice, listCurrency]);

  useEffect(() => {
    if (state.success) {
      setOpen(false);
    }
  }, [state.success]);

  // Rentabilidad de la Card Principal (Sin ITBIS)
  const cardResult = calcularRentabilidadVehiculo({
    precioLista: initialListPrice,
    monedaLista: listCurrency,
    precioCompra,
    monedaCompra,
    source,
    tasaCambio,
    tasas,
    costosAdicionales: costosRegistrados
  });

  // Rentabilidad en tiempo real dentro del modal de edición (Sin ITBIS)
  const modalResult = calcularRentabilidadVehiculo({
    precioLista: Number(priceInput) || 0,
    monedaLista: currencyInput,
    precioCompra,
    monedaCompra,
    source,
    tasaCambio,
    tasas,
    costosAdicionales: costosRegistrados
  });

  const { isProfitable, gananciaNeta, margenPct, moneda } = cardResult;

  return (
    <>
      <Card className={isProfitable ? "border-emerald-500/30 bg-emerald-500/5 shadow-sm transition-all" : "border-rose-500/30 bg-rose-500/5 shadow-sm transition-all"}>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
            {isProfitable ? (
              <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <TrendingDown className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            )}
            <span>{isProfitable ? "Beneficio Neto (Sin ITBIS)" : "Pérdida Neta (Sin ITBIS)"}</span>
          </CardTitle>

          <div className="flex items-center gap-2">
            {cardResult.ventaSinItbis > 0 && cardResult.totalCostosSinItbis > 0 ? (
              <Badge
                variant={isProfitable ? "success" : "destructive"}
                className="text-xs font-semibold px-2 py-0.5"
              >
                {isProfitable ? "+" : ""}{margenPct.toFixed(2)}% margen
              </Badge>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPriceInput(String(initialListPrice || 0));
                setCurrencyInput(listCurrency);
                setOpen(true);
              }}
              className="h-7 px-2 text-xs gap-1"
              title="Modificar precio de lista"
            >
              <Pencil className="h-3 w-3" />
              <span>Modificar</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 pt-1">
          {cardResult.totalCostosSinItbis <= 0 ? (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
              No hay costos registrados o falta la tasa de cambio; el margen no es confiable.
            </p>
          ) : null}
          <div>
            <div
              className={`text-2xl lg:text-3xl font-bold tracking-tight ${
                isProfitable
                  ? "text-emerald-600 dark:text-emerald-400"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {isProfitable ? "+" : "-"}{fmtMoneyDecimal(Math.abs(gananciaNeta), moneda)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Margen comercial neto · Venta sin ITBIS − Costos sin ITBIS
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2 border-t pt-3 text-xs">
            <div>
              <span className="text-muted-foreground block">Venta sin ITBIS:</span>
              <b className="font-semibold text-foreground">{fmtMoneyDecimal(cardResult.ventaSinItbis, moneda)}</b>
              <span className="text-[11px] text-muted-foreground block">
                (Lista: {fmtMoneyDecimal(cardResult.precioListaBruto, moneda)})
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block">Costos sin ITBIS:</span>
              <b className="font-semibold text-foreground">{fmtMoneyDecimal(cardResult.totalCostosSinItbis, moneda)}</b>
              <span className="text-[11px] text-muted-foreground block">
                {cardResult.isDealerPurchase
                  ? `(Compra neta: ${fmtMoneyDecimal(cardResult.compraSinItbis, moneda)})`
                  : `(Compra FOB: ${fmtMoneyDecimal(cardResult.compraSinItbis, moneda)})`}
              </span>
            </div>
          </div>

          {/* Botón para abrir el Modal de Detalle de Cálculo */}
          <div className="border-t pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setDetailsModalOpen(true)}
              className="w-full justify-center gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground h-8"
            >
              <Calculator className="h-3.5 w-3.5 text-primary" />
              <span>Ver detalle de cálculo</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Detalle de Cálculo */}
      <Dialog open={detailsModalOpen} onOpenChange={setDetailsModalOpen}>
        <DialogContent className="sm:max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Calculator className="h-4 w-4 text-primary" />
              <span>Detalle de Cálculo de Rentabilidad (Sin ITBIS)</span>
            </DialogTitle>
            <DialogDescription>
              Desglose matemático y fiscal de ingresos, deducción de tasas DGII y costos directos.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1 text-xs">
            {/* Banner de resultado */}
            <div className={`rounded-lg border p-3.5 ${isProfitable ? "border-emerald-500/20 bg-emerald-500/5" : "border-rose-500/20 bg-rose-500/5"}`}>
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <span>Beneficio neto proyectado:</span>
                <span className={`font-semibold ${isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {isProfitable ? "+" : ""}{margenPct.toFixed(2)}% margen comercial
                </span>
              </div>
              <div className={`text-2xl font-bold ${isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                {isProfitable ? "+" : "-"}{fmtMoneyDecimal(Math.abs(gananciaNeta), moneda)}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 border-t pt-2 text-[11px] text-muted-foreground">
                <div>
                  <span>Venta sin ITBIS:</span>
                  <b className="block font-semibold text-foreground">{fmtMoneyDecimal(cardResult.ventaSinItbis, moneda)}</b>
                </div>
                <div>
                  <span>Costos sin ITBIS:</span>
                  <b className="block font-semibold text-foreground">{fmtMoneyDecimal(cardResult.totalCostosSinItbis, moneda)}</b>
                </div>
              </div>
            </div>

            {/* 1. Desglose Venta */}
            <div className="rounded-lg border bg-card/60 p-3.5 space-y-2">
              <h5 className="font-semibold text-foreground flex items-center justify-between border-b pb-1.5 text-xs">
                <span>1. Ingreso de Venta (Sin ITBIS)</span>
                <span className="text-[11px] font-normal text-muted-foreground">Público Final</span>
              </h5>
              <div className="space-y-1.5 text-muted-foreground text-[11px]">
                <div className="flex justify-between">
                  <span>Precio de Lista:</span>
                  <span className="font-medium text-foreground">{fmtMoneyDecimal(cardResult.precioListaBruto, moneda)}</span>
                </div>
                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                  <span>(−) Tasas DGII (Placa, Marbete, CO2):</span>
                  <span>− {fmtMoneyDecimal(cardResult.tasasVenta, moneda)}</span>
                </div>
                <div className="flex justify-between">
                  <span>(=) Subtotal vehículo con ITBIS:</span>
                  <span>{fmtMoneyDecimal(cardResult.precioVentaLimpioConItbis, moneda)}</span>
                </div>
                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                  <span>(−) ITBIS Venta (18% pasivo DGII):</span>
                  <span>− {fmtMoneyDecimal(cardResult.itbisVenta, moneda)}</span>
                </div>
                <div className="flex justify-between border-t pt-1.5 font-semibold text-foreground">
                  <span className="text-primary">(=) Venta Neta Real (Sin ITBIS):</span>
                  <span className="text-primary">{fmtMoneyDecimal(cardResult.ventaSinItbis, moneda)}</span>
                </div>
              </div>
            </div>

            {/* 2. Desglose Costos */}
            <div className="rounded-lg border bg-card/60 p-3.5 space-y-2">
              <h5 className="font-semibold text-foreground flex items-center justify-between border-b pb-1.5 text-xs">
                <span>2. Costos de Adquisición y Operativos</span>
                <span className="text-[11px] font-normal text-muted-foreground">{cardResult.isDealerPurchase ? "Compra Dealer" : "Importación"}</span>
              </h5>
              <div className="space-y-1.5 text-muted-foreground text-[11px]">
                {cardResult.isDealerPurchase ? (
                  <>
                    <div className="flex justify-between">
                      <span>Factura Compra Dealer:</span>
                      <span className="font-medium text-foreground">{fmtMoneyDecimal(cardResult.costoCompraBruto, moneda)}</span>
                    </div>
                    <div className="flex justify-between text-amber-600 dark:text-amber-400">
                      <span>(−) Tasas DGII (Placa, Marbete, CO2):</span>
                      <span>− {fmtMoneyDecimal(cardResult.tasasCompra, moneda)}</span>
                    </div>
                    <div className="flex justify-between text-amber-600 dark:text-amber-400">
                      <span>(−) ITBIS Crédito Fiscal (18%):</span>
                      <span>− {fmtMoneyDecimal(cardResult.itbisCompra, moneda)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>(=) Compra Base Sin ITBIS:</span>
                      <span className="font-medium text-foreground">{fmtMoneyDecimal(cardResult.compraSinItbis, moneda)}</span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span>Costo Compra FOB / Exterior (Sin ITBIS):</span>
                      <span className="font-medium text-foreground">{fmtMoneyDecimal(cardResult.compraSinItbis, moneda)}</span>
                    </div>
                    {!cardResult.isDealerPurchase && cifUsd && cifUsd > 0 ? (
                      <div className="mt-1.5 rounded bg-muted/40 p-2 space-y-1 text-[11px] border border-dashed">
                        <div className="flex justify-between font-medium text-foreground">
                          <span>Referencia Aduanal CIF (USD):</span>
                          <span>{fmtMoneyDecimal(cifUsd, "USD")}</span>
                        </div>
                        {tasaCambio && tasaCambio > 0 ? (
                          <div className="flex justify-between text-muted-foreground text-[10px]">
                            <span>Tasa de liquidación aduanal:</span>
                            <span>RD$ {tasaCambio.toFixed(2)} / USD</span>
                          </div>
                        ) : null}
                        <p className="text-[10px] text-muted-foreground pt-0.5 leading-snug">
                          Base imponible utilizada para liquidar la 1ra Placa (17% del CIF) e Impuesto CO2 ante DGII / Aduanas.
                        </p>
                      </div>
                    ) : null}
                  </>
                )}
                {cardResult.otrosCostosDirectos > 0 ? (
                  <div className="flex justify-between">
                    <span>(+) Otros costos directos (Fletes/Aduana/Taller):</span>
                    <span className="font-medium text-foreground">+ {fmtMoneyDecimal(cardResult.otrosCostosDirectos, moneda)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between border-t pt-1.5 font-semibold text-foreground">
                  <span className="text-primary">(=) Total Costos (Sin ITBIS):</span>
                  <span className="text-primary">{fmtMoneyDecimal(cardResult.totalCostosSinItbis, moneda)}</span>
                </div>
              </div>
            </div>

            {/* 3. Resumen y Fórmulas */}
            <div className="rounded-lg border bg-muted/30 p-3 space-y-2 text-[11px]">
              <div className="flex justify-between font-semibold text-xs">
                <span>Beneficio Neto Proyectado:</span>
                <span className={isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                  {isProfitable ? "+" : "-"}{fmtMoneyDecimal(Math.abs(gananciaNeta), moneda)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Margen Comercial (%):</span>
                <span className="font-semibold">{margenPct.toFixed(2)}% de la venta neta</span>
              </div>
              <p className="text-[11px] text-muted-foreground border-t pt-2 mt-1 leading-relaxed flex items-start gap-1.5">
                <Info className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                <span>
                  El ITBIS (18%) es un impuesto trasladable a la DGII. El dealer liquida {fmtMoneyDecimal(Math.abs(cardResult.itbisDiferencial), moneda)} ante la DGII, por lo que no constituye ganancia ni costo para el margen del negocio.
                </span>
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDetailsModalOpen(false)}
            >
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal para modificar precio de lista */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Modificar Precio de Lista</DialogTitle>
            <DialogDescription>
              Ajusta el precio de lista del vehículo. El margen y beneficio se recalculan en tiempo real sin ITBIS.
            </DialogDescription>
          </DialogHeader>

          <form action={submit} className="space-y-4">
            <input type="hidden" name="vehicle_id" value={vehicleId} />

            <div className="space-y-2">
               <HelpLabel htmlFor="modal-list-price" help="Precio público de venta del vehículo con ITBIS incluido. Se usa para recalcular el margen y beneficio proyectados.">Precio de Lista (Público Final)</HelpLabel>
              <div className="flex gap-2">
                <Select
                  name="list_currency"
                  value={currencyInput}
                  onValueChange={(val: "DOP" | "USD") => setCurrencyInput(val)}
                >
                  <SelectTrigger className="w-28">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DOP">DOP (RD$)</SelectItem>
                    <SelectItem value="USD">USD ($)</SelectItem>
                  </SelectContent>
                </Select>
                <Input
                  id="modal-list-price"
                  name="list_price"
                  type="number"
                  step="0.01"
                  min="0"
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  placeholder="0.00"
                  className="flex-1"
                  autoFocus
                  required
                />
              </div>
            </div>

            {/* Vista previa en tiempo real del impacto en margen sin ITBIS */}
            <div className={`rounded-lg border p-3.5 ${modalResult.isProfitable ? "border-emerald-500/20 bg-emerald-500/5" : "border-rose-500/20 bg-rose-500/5"}`}>
              <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                <span>Beneficio neto proyectado:</span>
                <span className={`font-semibold ${modalResult.isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                  {modalResult.isProfitable ? "+" : ""}{modalResult.margenPct.toFixed(2)}% margen
                </span>
              </div>
              <div className={`text-xl font-bold ${modalResult.isProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                {modalResult.isProfitable ? "+" : "-"}{fmtMoneyDecimal(Math.abs(modalResult.gananciaNeta), currencyInput)}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2 border-t pt-2 text-[11px] text-muted-foreground">
                <div>
                  <span>Venta sin ITBIS:</span>
                  <b className="block font-semibold text-foreground">{fmtMoneyDecimal(modalResult.ventaSinItbis, currencyInput)}</b>
                </div>
                <div>
                  <span>Costos sin ITBIS:</span>
                  <b className="block font-semibold text-foreground">{fmtMoneyDecimal(modalResult.totalCostosSinItbis, currencyInput)}</b>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={pending}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={pending}
              >
                {pending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Check className="mr-2 h-4 w-4" />
                )}
                Guardar cambios
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
