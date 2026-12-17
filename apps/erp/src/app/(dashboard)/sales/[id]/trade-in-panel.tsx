"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  HelpTooltip,
  Input,
  Label,
  Select,
  SelectContent,
  SelectEmpty,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@autiva/ui/components";
import { ArrowLeftRight, ExternalLink, RotateCcw } from "lucide-react";
import { fmtDate, fmtMoney, fmtMoneyDecimal, ORDER_STATUS_LABELS, VEHICLE_STATUS_LABELS } from "@/lib/format";
import { convertTradeInToSaleCurrency } from "@/lib/sale-trade-in";
import { useToastAction } from "@/lib/use-toast-action";
import { registerSaleTradeInAction, voidSaleTradeInAction } from "../actions";

export interface TradeInRecordView {
  id: string;
  vehicle_id: string;
  owner_id: string;
  owner_authorization_ref: string | null;
  purchase_order_id: string;
  acquisition_doc_ref: string;
  agreed_value: number;
  currency: "DOP" | "USD";
  exchange_rate: number | null;
  applied_amount: number;
  received_at: string;
  notes: string | null;
  status: string;
  void_reason: string | null;
  voided_at: string | null;
  vehicle: {
    id: string;
    stock_no: string;
    vin: string;
    make: string;
    model: string;
    year: number | null;
    status: string;
  } | null;
  owner: {
    id: string;
    full_name: string;
  } | null;
  purchase_order: {
    id: string;
    po_no: string;
    status: string;
    total: number;
    currency: string;
    dealer_invoice_no: string | null;
  } | null;
}

interface TradeInVehicleOption {
  id: string;
  label: string;
  purchase_price: number | null;
  purchase_currency: string;
  dealer_invoice_no: string | null;
}

interface Props {
  orderId: string;
  customerId: string | null;
  orderCurrency: "DOP" | "USD";
  orderStatus: string;
  saleType: string;
  downPayment: number;
  orderTotal: number;
  dealerFinancedAmount: number;
  defaultExchangeRate: number | null;
  canEdit: boolean;
  activeTradeIn: TradeInRecordView | null;
  voidedTradeIns: TradeInRecordView[];
  resaleOrder: { id: string; order_no: string; status: string } | null;
  customers: { id: string; full_name: string }[];
  tradeInVehicles: TradeInVehicleOption[];
}

const PO_STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  placed: "Emitida",
  received: "Recibida",
  cancelled: "Cancelada"
};

export function SaleTradeInPanel({
  orderId,
  customerId,
  orderCurrency,
  orderStatus,
  saleType,
  downPayment,
  orderTotal,
  dealerFinancedAmount,
  defaultExchangeRate,
  canEdit,
  activeTradeIn,
  voidedTradeIns,
  resaleOrder,
  customers,
  tradeInVehicles
}: Props) {
  const registerAction = useToastAction(registerSaleTradeInAction);
  const voidAction = useToastAction(voidSaleTradeInAction);

  const [showForm, setShowForm] = useState(false);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [vehicleId, setVehicleId] = useState("");
  const [stockNo, setStockNo] = useState("");
  const [vin, setVin] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [color, setColor] = useState("");
  const [mileage, setMileage] = useState("0");
  const [ownerId, setOwnerId] = useState(customerId ?? "");
  const [ownerAuthRef, setOwnerAuthRef] = useState("");
  const [acquisitionRef, setAcquisitionRef] = useState("");
  const [currency, setCurrency] = useState<"DOP" | "USD">(orderCurrency);
  const [agreedValue, setAgreedValue] = useState(0);
  const [exchangeRate, setExchangeRate] = useState<string>(defaultExchangeRate ? String(defaultExchangeRate) : "");
  const [receivedAt, setReceivedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [voidReason, setVoidReason] = useState("");

  const isOrderEditable = orderStatus === "draft" || orderStatus === "confirmed";
  const effectiveOwnerId = ownerId || customerId || "";
  const requiresOwnerAuth = Boolean(customerId && effectiveOwnerId && effectiveOwnerId !== customerId);
  const needsExchangeRate = currency !== orderCurrency;

  const conversion = useMemo(() => {
    if (agreedValue <= 0) return null;
    const rate = exchangeRate ? Number(exchangeRate) : null;
    return convertTradeInToSaleCurrency({
      agreedValue,
      tradeInCurrency: currency,
      saleCurrency: orderCurrency,
      exchangeRate: rate
    });
  }, [agreedValue, currency, orderCurrency, exchangeRate]);

  const maxAllowedTradeIn = saleType === "cash"
    ? Math.max(0, Math.round((orderTotal - downPayment) * 100) / 100)
    : Math.max(0, Math.round((orderTotal - downPayment - dealerFinancedAmount) * 100) / 100);
  const exceedsMax = Boolean(conversion?.ok && conversion.appliedAmount > maxAllowedTradeIn + 0.01);

  const handleExistingSelect = (id: string) => {
    setVehicleId(id);
    const chosen = tradeInVehicles.find((item) => item.id === id);
    if (chosen) {
      if (chosen.purchase_price && chosen.purchase_price > 0) {
        setAgreedValue(Number(chosen.purchase_price));
      }
      if (chosen.purchase_currency === "DOP" || chosen.purchase_currency === "USD") {
        setCurrency(chosen.purchase_currency);
      }
      if (chosen.dealer_invoice_no) {
        setAcquisitionRef(chosen.dealer_invoice_no);
      }
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <ArrowLeftRight className="h-4 w-4 text-muted-foreground" />
          Permuta y vínculo de compra
          <HelpTooltip text="Vehicule entregado como parte de pago de esta venta y su compra relacionada. Una permuta activa ajusta el monto a financiar o el efectivo y bloquea la cancelación de la orden." />
        </CardTitle>
        {activeTradeIn ? (
          <Badge variant="outline">Activa · {fmtMoney(activeTradeIn.applied_amount, orderCurrency)}</Badge>
        ) : (
          <Badge variant="outline">Sin permuta activa</Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-4 text-sm">
        {activeTradeIn ? (
          <div className="space-y-3 rounded-lg border bg-muted/20 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">
                  {activeTradeIn.vehicle
                    ? `${activeTradeIn.vehicle.make} ${activeTradeIn.vehicle.model} ${activeTradeIn.vehicle.year ?? ""}`
                    : "Vehículo recibido"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Stock {activeTradeIn.vehicle?.stock_no ?? "-"} ·{" "}
                  <span className="font-mono">{activeTradeIn.vehicle?.vin ?? "-"}</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeTradeIn.vehicle ? (
                  <Badge variant="outline">
                    {VEHICLE_STATUS_LABELS[activeTradeIn.vehicle.status] ?? activeTradeIn.vehicle.status}
                  </Badge>
                ) : null}
                <Button asChild size="sm" variant="outline">
                  <Link href={`/inventory/${activeTradeIn.vehicle_id}`}>
                    Ver ficha
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  Titular de la unidad
                  <HelpTooltip text="Cliente titular del vehículo recibido en permuta." />
                </p>
                <p className="font-medium">{activeTradeIn.owner?.full_name ?? "-"}</p>
                {activeTradeIn.owner_authorization_ref ? (
                  <p className="text-xs text-muted-foreground">Autorización: {activeTradeIn.owner_authorization_ref}</p>
                ) : null}
              </div>
              <div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  Compra relacionada
                  <HelpTooltip text="Orden de compra y comprobante con que se adquirió el vehículo recibido." />
                </p>
                <p className="font-medium">
                  {activeTradeIn.purchase_order?.po_no ?? "-"}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({PO_STATUS_LABELS[activeTradeIn.purchase_order?.status ?? ""] ?? activeTradeIn.purchase_order?.status ?? "-"})
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">Comprobante: {activeTradeIn.acquisition_doc_ref}</p>
              </div>
              <div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  Valoración y aplicación
                  <HelpTooltip text="Valor pactado del vehículo recibido y el monto que se aplica como parte de pago de esta orden (convertido a la moneda de la venta)." />
                </p>
                <p className="font-medium">
                  Pactado: {fmtMoneyDecimal(activeTradeIn.agreed_value, activeTradeIn.currency)}
                </p>
                <p className="text-xs text-muted-foreground">
                  Aplicado: <b>{fmtMoney(activeTradeIn.applied_amount, orderCurrency)}</b>
                  {activeTradeIn.exchange_rate ? ` (tasa ${Number(activeTradeIn.exchange_rate).toFixed(4)})` : ""} · {fmtDate(activeTradeIn.received_at)}
                </p>
              </div>
            </div>

            {activeTradeIn.notes ? (
              <p className="text-xs text-muted-foreground border-t pt-2">{activeTradeIn.notes}</p>
            ) : null}

            {resaleOrder ? (
              <div className="rounded-md border bg-background px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <span>
                  Unidad recibida asociada a reventa:{" "}
                  <b>{resaleOrder.order_no}</b> ({ORDER_STATUS_LABELS[resaleOrder.status] ?? resaleOrder.status})
                </span>
                <Link href={`/sales/${resaleOrder.id}`} className="underline underline-offset-2 font-medium">
                  Abrir orden de reventa
                </Link>
              </div>
            ) : null}

            {canEdit && isOrderEditable ? (
              saleType === "financed" ? (
                <form action={voidAction.submit} className="space-y-2 border-t pt-3">
                  <input type="hidden" name="order_id" value={orderId} />
                  <Label htmlFor="void_trade_in_reason" className="flex flex-wrap items-center gap-1 text-xs">
                    <span>Anular permuta antes de facturar (el monto pendiente se traslada al financiamiento bancario)</span>
                    <HelpTooltip text="Anula la permuta registrada en una venta financiada. El valor que cubría la permuta se traslada al financiamiento bancario; requiere un motivo de al menos 5 caracteres." />
                  </Label>
                  <div className="flex flex-wrap gap-2">
                    <Input
                      id="void_trade_in_reason"
                      name="void_reason"
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      placeholder="Motivo de anulación (mínimo 5 caracteres)"
                      minLength={5}
                      maxLength={300}
                      required
                      className="min-w-[240px] flex-1"
                    />
                    <Button type="submit" variant="destructive" size="sm" disabled={voidAction.pending}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      {voidAction.pending ? "Anulando…" : "Anular permuta"}
                    </Button>
                  </div>
                  {voidAction.state.error ? <p className="text-xs text-destructive">{voidAction.state.error}</p> : null}
                </form>
              ) : (
                <p className="border-t pt-2 text-xs text-muted-foreground">
                  En ventas de contado debes cancelar la orden completa para revertir la permuta aplicada.
                </p>
              )
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            {!isOrderEditable ? (
              <p className="text-muted-foreground">La orden ya no admite registro de permutas.</p>
            ) : !canEdit ? (
              <p className="text-muted-foreground">No hay permuta vinculada a esta orden.</p>
            ) : saleType === "cash" && downPayment > 0 ? (
              <p className="text-muted-foreground">
                En ventas de contado con cobro inicial ya registrado, cancela la orden y créala nuevamente con la permuta para ajustar el efectivo.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-muted-foreground">
                    Puedes recibir un vehículo como parte de pago antes de facturar. Disponible máximo: <b>{fmtMoney(maxAllowedTradeIn, orderCurrency)}</b>.
                  </p>
                  <div className="flex items-center gap-1">
                    <Button type="button" variant="outline" size="sm" onClick={() => setShowForm((v) => !v)}>
                      {showForm ? "Cerrar formulario" : "Vincular permuta"}
                    </Button>
                    <HelpTooltip text="Abre el formulario para registrar un vehículo recibido como parte de pago o vincular una unidad trade-in existente. Debe hacerse antes de facturar." />
                  </div>
                </div>

                {showForm ? (
                  <form action={registerAction.submit} className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-2">
                    <input type="hidden" name="order_id" value={orderId} />
                    <input type="hidden" name="has_trade_in" value="on" />

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label>Origen de la unidad recibida *</Label>
                        <HelpTooltip text="Elige si registras un vehículo nuevo en permuta o seleccionas una unidad trade-in que ya está en inventario." />
                      </div>
                      <Select name="trade_in_mode" value={mode} onValueChange={(v) => setMode(v === "existing" ? "existing" : "new")}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="new">Registrar vehículo nuevo en permuta</SelectItem>
                          <SelectItem value="existing">Seleccionar unidad trade-in existente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {mode === "existing" ? (
                      <div className="grid gap-1.5">
                        <div className="flex items-center gap-1">
                          <Label>Unidad en inventario (origen permuta) *</Label>
                          <HelpTooltip text="Unidades con origen permuta que están libres en inventario. Al elegirla se completan sus datos y el valor de compra como referencia." />
                        </div>
                        <Select name="trade_in_vehicle_id" value={vehicleId} onValueChange={handleExistingSelect}>
                          <SelectTrigger><SelectValue placeholder="Selecciona unidad elegible" /></SelectTrigger>
                          <SelectContent>
                            {tradeInVehicles.length ? tradeInVehicles.map((v) => (
                              <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
                            )) : <SelectEmpty>No hay unidades trade-in libres disponibles.</SelectEmpty>}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : (
                      <>
                        <div className="grid gap-1.5">
                          <div className="flex items-center gap-1">
                            <Label htmlFor="panel_trade_in_stock_no">Stock *</Label>
                            <HelpTooltip text="Número de stock con que quedará identificado el vehículo recibido en el inventario." />
                          </div>
                          <Input id="panel_trade_in_stock_no" name="trade_in_stock_no" value={stockNo} onChange={(e) => setStockNo(e.target.value)} required maxLength={60} />
                        </div>
                        <div className="grid gap-1.5">
                          <div className="flex items-center gap-1">
                            <Label htmlFor="panel_trade_in_vin">VIN *</Label>
                            <HelpTooltip text="Número de identificación vehicular (chasis) del vehículo recibido." />
                          </div>
                          <Input id="panel_trade_in_vin" name="trade_in_vin" value={vin} onChange={(e) => setVin(e.target.value.toUpperCase())} required minLength={5} maxLength={17} />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="panel_trade_in_make">Marca *</Label>
                          <Input id="panel_trade_in_make" name="trade_in_make" value={make} onChange={(e) => setMake(e.target.value)} required />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="panel_trade_in_model">Modelo *</Label>
                          <Input id="panel_trade_in_model" name="trade_in_model" value={model} onChange={(e) => setModel(e.target.value)} required />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="panel_trade_in_year">Año</Label>
                          <Input id="panel_trade_in_year" name="trade_in_year" type="number" min={1900} max={2100} value={year} onChange={(e) => setYear(e.target.value)} />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="panel_trade_in_color">Color</Label>
                          <Input id="panel_trade_in_color" name="trade_in_color" value={color} onChange={(e) => setColor(e.target.value)} />
                        </div>
                        <div className="grid gap-1.5">
                          <Label htmlFor="panel_trade_in_mileage">Millaje / Km</Label>
                          <Input id="panel_trade_in_mileage" name="trade_in_mileage" type="number" min={0} value={mileage} onChange={(e) => setMileage(e.target.value)} />
                        </div>
                      </>
                    )}

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label>Titular *</Label>
                        <HelpTooltip text="Cliente que entrega el vehículo recibido. Si es una persona distinta al comprador, se exigirá su autorización de venta." />
                      </div>
                      <Select name="trade_in_owner_id" value={effectiveOwnerId} onValueChange={setOwnerId}>
                        <SelectTrigger><SelectValue placeholder="Selecciona titular" /></SelectTrigger>
                        <SelectContent>
                          {customers.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.id === customerId ? `${c.full_name} (comprador)` : c.full_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {requiresOwnerAuth ? (
                      <div className="grid gap-1.5">
                        <div className="flex items-center gap-1">
                          <Label htmlFor="panel_trade_in_auth_ref">Autorización de venta del titular *</Label>
                          <HelpTooltip text="Referencia del poder o autorización con que el titular autoriza la venta del vehículo recibido cuando no es el comprador." />
                        </div>
                        <Input
                          id="panel_trade_in_auth_ref"
                          name="trade_in_authorization_ref"
                          value={ownerAuthRef}
                          onChange={(e) => setOwnerAuthRef(e.target.value)}
                          required
                          minLength={3}
                          maxLength={120}
                          placeholder="Poder o autorización"
                        />
                      </div>
                    ) : null}

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label htmlFor="panel_trade_in_acq_ref">Referencia comprobante / acto *</Label>
                        <HelpTooltip text="Referencia del comprobante o acto con que se documenta la recepción del vehículo (acta, contrato, etc.)." />
                      </div>
                      <Input
                        id="panel_trade_in_acq_ref"
                        name="trade_in_acquisition_ref"
                        value={acquisitionRef}
                        onChange={(e) => setAcquisitionRef(e.target.value)}
                        required
                        minLength={2}
                        maxLength={120}
                        placeholder="Ej. ACT-PERM-001"
                      />
                    </div>

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label htmlFor="panel_trade_in_agreed_value">Valor acordado *</Label>
                        <HelpTooltip text="Valor convenido del vehículo recibido en permuta. Se convierte a la moneda de la orden para aplicarlo como parte de pago." />
                      </div>
                      <Input
                        id="panel_trade_in_agreed_value"
                        name="trade_in_agreed_value"
                        type="number"
                        min={0.01}
                        step="0.01"
                        required
                        value={agreedValue || ""}
                        onChange={(e) => setAgreedValue(Number(e.target.value) || 0)}
                      />
                    </div>

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label>Moneda de valoración *</Label>
                        <HelpTooltip text="Moneda en la que se pactó el valor del vehículo recibido. Si difiere de la moneda de la orden se usará la tasa de cambio." />
                      </div>
                      <Select name="trade_in_currency" value={currency} onValueChange={(v) => setCurrency(v === "USD" ? "USD" : "DOP")}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {needsExchangeRate ? (
                      <div className="grid gap-1.5">
                        <div className="flex items-center gap-1">
                          <Label htmlFor="panel_trade_in_rate">Tasa de cambio USD→DOP *</Label>
                          <HelpTooltip text="Tasa con la que se convierte el valor acordado en USD a la moneda de la orden." />
                        </div>
                        <Input
                          id="panel_trade_in_rate"
                          name="trade_in_exchange_rate"
                          type="number"
                          min={0.0001}
                          step="0.0001"
                          required
                          value={exchangeRate}
                          onChange={(e) => setExchangeRate(e.target.value)}
                          placeholder="Ej. 60.2500"
                        />
                      </div>
                    ) : (
                      <input type="hidden" name="trade_in_exchange_rate" value={exchangeRate} />
                    )}

                    <div className="grid gap-1.5">
                      <div className="flex items-center gap-1">
                        <Label htmlFor="panel_trade_in_received_at">Fecha de recepción *</Label>
                        <HelpTooltip text="Fecha en que el concesionario recibe físicamente el vehículo en permuta." />
                      </div>
                      <Input
                        id="panel_trade_in_received_at"
                        name="trade_in_received_at"
                        type="date"
                        required
                        value={receivedAt}
                        onChange={(e) => setReceivedAt(e.target.value)}
                      />
                    </div>

                    <div className="grid gap-1.5 md:col-span-2">
                      <Label htmlFor="panel_trade_in_notes">Observaciones</Label>
                      <Input
                        id="panel_trade_in_notes"
                        name="trade_in_notes"
                        maxLength={500}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                      />
                    </div>

                    {conversion && !conversion.ok ? (
                      <p className="text-xs font-medium text-destructive md:col-span-2">{conversion.error}</p>
                    ) : conversion?.ok ? (
                      <p className={`text-xs md:col-span-2 ${exceedsMax ? "font-medium text-destructive" : "text-muted-foreground"}`}>
                        {exceedsMax
                          ? `El monto aplicado (${fmtMoney(conversion.appliedAmount, orderCurrency)}) supera el saldo disponible (${fmtMoney(maxAllowedTradeIn, orderCurrency)}).`
                          : `Se aplicarán ${fmtMoney(conversion.appliedAmount, orderCurrency)} como parte de pago de la orden.`}
                      </p>
                    ) : null}

                    {registerAction.state.error ? (
                      <p className="text-xs font-medium text-destructive md:col-span-2">{registerAction.state.error}</p>
                    ) : null}

                    <div className="md:col-span-2">
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="submit"
                          disabled={registerAction.pending || exceedsMax || Boolean(conversion && !conversion.ok)}
                        >
                          {registerAction.pending ? "Registrando…" : "Registrar permuta"}
                        </Button>
                        <HelpTooltip text="Registra el vehículo recibido y lo aplica como parte de pago de la orden. Debe realizarse antes de facturar." />
                      </div>
                    </div>
                  </form>
                ) : null}
              </>
            )}
          </div>
        )}

        {voidedTradeIns.length > 0 ? (
          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Permutas anuladas en esta orden
            </p>
            <div className="space-y-1.5">
              {voidedTradeIns.map((item) => (
                <div key={item.id} className="rounded border px-3 py-2 text-xs text-muted-foreground flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {item.vehicle ? `${item.vehicle.make} ${item.vehicle.model} (${item.vehicle.stock_no})` : "Unidad"} ·{" "}
                    Comprobante {item.acquisition_doc_ref} · {fmtMoney(item.applied_amount, orderCurrency)}
                  </span>
                  <span>
                    {item.voided_at ? `${fmtDate(item.voided_at)} · ` : ""}
                    {item.void_reason ?? "Anulada"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
