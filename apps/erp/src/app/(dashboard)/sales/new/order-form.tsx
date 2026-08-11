"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Button, Checkbox, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createSaleOrderAction, getCustomerDocAction, type ActionResult } from "../actions";
import { calcularFacturaDgii } from "@/lib/dgii-tax";
import { formatCedula, fmtMoney, fmtMoneyDecimal } from "@/lib/format";

const initialState: ActionResult = {};

function formatCustomerDoc(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length > 9 || value.includes("-") ? formatCedula(value) : digits;
}

interface VehicleOption {
  id: string;
  label: string;
  cif_usd: number | null;
  co2_g_km: number | null;
  year: number | null;
  list_price: number | null;
}

interface Props {
  customers: { id: string; full_name: string }[];
  vehicles: VehicleOption[];
  salespeople: { id: string; full_name: string }[];
}

export function OrderForm({ customers, vehicles, salespeople }: Props) {
  const [state, action, pending] = useActionState(createSaleOrderAction, initialState);
  const [vehicleId, setVehicleId] = useState("");
  const [salePrice, setSalePrice] = useState(0);
  const [tasaCambio, setTasaCambio] = useState<number | undefined>(undefined);
  const [saleCurrency, setSaleCurrency] = useState("DOP");
  const [downPayment, setDownPayment] = useState(0);
  const [financedManual, setFinancedManual] = useState<number | null>(null);
  const [saleType, setSaleType] = useState("financed");
  const [paymentMethod, setPaymentMethod] = useState("financiamiento");
  const [ncfType, setNcfType] = useState("");
  const [customerDoc, setCustomerDoc] = useState("");
  const [customerDocVerified, setCustomerDocVerified] = useState(false);
  const [saveDoc, setSaveDoc] = useState(true);
  const [, fetchDoc] = useTransition();

  const vehicle = useMemo(() => vehicles.find((v) => v.id === vehicleId), [vehicles, vehicleId]);
  const anioActual = new Date().getFullYear();

  const factura = useMemo(
    () =>
      calcularFacturaDgii({
        cifUsd: vehicle?.cif_usd,
        tasaCambio: tasaCambio || 0,
        co2GPerKm: vehicle?.co2_g_km,
        anioFabricacion: vehicle?.year,
        anioActual,
        precioVenta: salePrice,
        moneda: saleCurrency as "DOP" | "USD"
      }),
    [vehicle, tasaCambio, salePrice, saleCurrency, anioActual]
  );

  const cur = saleCurrency as "DOP" | "USD";
  const hasCif = Boolean(vehicle?.cif_usd);
  const requiresExchangeRate = saleCurrency === "USD" || hasCif;
  const autoFinanced = Math.max(0, factura.totalRedondo - downPayment);
  const financedInput = saleType === "cash" ? 0 : (financedManual ?? autoFinanced);
  const extra = Math.max(0, financedInput - autoFinanced);
  const co2Preview = factura.co2 + extra;
  const totalPreview = factura.totalRedondo + extra;

  const handleCustomerChange = (customerId: string) => {
    setCustomerDoc("");
    setNcfType("");
    setCustomerDocVerified(false);
    fetchDoc(async () => {
      const doc = await getCustomerDocAction(customerId);
      if (doc) {
        setCustomerDoc(doc.is_company ? doc.doc : formatCedula(doc.doc));
        setCustomerDocVerified(doc.verified);
        setNcfType(doc.is_company ? "B01" : "B02");
      }
    });
  };

  const handleVehicleChange = (id: string) => {
    setVehicleId(id);
    const selectedVehicle = vehicles.find((v) => v.id === id);
    setSalePrice(selectedVehicle?.list_price ? Math.round(selectedVehicle.list_price * 1.18 * 100) / 100 : 0);
  };

  const isFinanced = saleType === "financed";
  const handleSaleTypeChange = (value: string) => {
    setSaleType(value);
    setPaymentMethod(value === "cash" ? "efectivo" : "financiamiento");
  };

  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label>Cliente *</Label>
          <Select name="customer_id" required onValueChange={handleCustomerChange}>
            <SelectTrigger><SelectValue placeholder="Selecciona cliente" /></SelectTrigger>
            <SelectContent>
              {customers.length ? customers.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>
              )) : <SelectEmpty>Registra un cliente antes de crear la venta.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label>Tipo de venta *</Label>
          <Select name="sale_type" defaultValue="financed" onValueChange={handleSaleTypeChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="financed">Financiamiento</SelectItem>
              <SelectItem value="cash">Contado (pago completo)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label>Tipo de facturación *</Label>
          <Select name="ncf_type" value={ncfType} onValueChange={setNcfType}>
            <SelectTrigger><SelectValue placeholder="Selecciona tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="B01">B01 — Crédito Fiscal (empresa)</SelectItem>
              <SelectItem value="B02">B02 — Consumo (persona)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label>Documento fiscal (cédula/RNC)</Label>
            <Input name="customer_doc" value={customerDoc} onChange={(e) => setCustomerDoc(formatCustomerDoc(e.target.value))} placeholder="000-1234567-8 o 131234567" />
           {customerDoc ? <p className={customerDocVerified ? "text-xs text-success" : "text-xs text-warning"}>{customerDocVerified ? "Documento verificado" : "Documento pendiente de verificación"}</p> : null}
          <div className="flex items-center gap-2">
            <Checkbox id="save_doc_to_customer" checked={saveDoc} onCheckedChange={(v) => setSaveDoc(Boolean(v))} />
            <Label htmlFor="save_doc_to_customer" className="text-xs text-muted-foreground">Guardar documento en la ficha del cliente</Label>
          </div>
          <input type="hidden" name="save_doc_to_customer" value={saveDoc ? "on" : ""} />
        </div>

        <div className="grid gap-2">
          <Label>Vehículo *</Label>
          <Select name="vehicle_id" required onValueChange={handleVehicleChange}>
            <SelectTrigger><SelectValue placeholder="Selecciona vehículo" /></SelectTrigger>
            <SelectContent>
              {vehicles.length ? vehicles.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
              )) : <SelectEmpty>No hay vehículos disponibles para vender.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="sale_price">Precio de venta (incl. ITBIS) *</Label>
          <Input id="sale_price" name="sale_price" type="number" min={1} step="0.01" required value={salePrice || ""} onChange={(e) => setSalePrice(Number(e.target.value))} />
        </div>

        <div className="grid gap-2">
          <Label>Moneda</Label>
          <Select name="sale_currency" defaultValue="DOP" onValueChange={setSaleCurrency}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="tasa_cambio">Tasa de cambio USD→DOP{requiresExchangeRate ? " *" : ""}</Label>
          <Input id="tasa_cambio" name="tasa_cambio" type="number" min={requiresExchangeRate ? 0.01 : 0} step="0.01" required={requiresExchangeRate} onChange={(e) => setTasaCambio(Number(e.target.value))} />
          <p className="text-xs text-muted-foreground">Requerida para ventas en USD y para calcular Primera Placa y CO2 (17% y escala por emisiones del CIF).</p>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="down_payment">Cuota inicial</Label>
          <Input id="down_payment" name="down_payment" type="number" min={0} step="0.01" defaultValue={0} onChange={(e) => setDownPayment(Number(e.target.value))} />
        </div>

        {isFinanced ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor="financed_amount">Monto a financiar</Label>
              <Input id="financed_amount" name="financed_amount" type="number" min={0} step="0.01"
                value={financedManual !== null ? financedManual : (autoFinanced > 0 ? autoFinanced : "")}
                onChange={(e) => setFinancedManual(Number(e.target.value) || 0)} />
              <p className="text-xs text-muted-foreground">Auto: {fmtMoney(autoFinanced, cur)}. Si increases el monto, el excedente se suma a CO2.</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="financing_institution">Institución financiera</Label>
              <Input id="financing_institution" name="financing_institution" type="text" placeholder="Banco, financiera…" />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="term_months">Plazo (meses)</Label>
              <Input id="term_months" name="term_months" type="number" min={0} defaultValue={0} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="interest_rate">Tasa anual (%)</Label>
              <Input id="interest_rate" name="interest_rate" type="number" min={0} step="0.01" defaultValue={0} />
            </div>
          </>
        ) : (
          <input type="hidden" name="financed_amount" value="0" />
        )}

        <div className="grid gap-2">
          <Label>Vendedor</Label>
          <Select name="salesperson_id">
            <SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger>
            <SelectContent>
              {salespeople.length ? salespeople.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>
              )) : <SelectEmpty>No hay vendedores disponibles.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="sale_date">Fecha de venta</Label>
          <Input id="sale_date" name="sale_date" type="date" />
        </div>

        <div className="grid gap-2">
          <Label htmlFor="due_date">Fecha límite de pago{isFinanced ? " *" : ""}</Label>
          <Input id="due_date" name="due_date" type="date" required={isFinanced} />
        </div>

        <div className="grid gap-2">
          <Label>Forma de pago</Label>
          <Select name="payment_method" value={paymentMethod} onValueChange={setPaymentMethod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="efectivo">Efectivo</SelectItem>
              <SelectItem value="transferencia">Transferencia</SelectItem>
              <SelectItem value="tarjeta">Tarjeta</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
              <SelectItem value="financiamiento">Financiamiento</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
          <Label htmlFor="bank_origin_destination">Banco origen/destino</Label>
          <Input id="bank_origin_destination" name="bank_origin_destination" placeholder="Requerido para transferencia o cheque" />
        </div>

        <div className="grid gap-2 md:col-span-2">
          <Label htmlFor="notes">Notas comerciales</Label>
          <Textarea id="notes" name="notes" rows={2} placeholder="Notas que aparecerán en la factura" />
        </div>
      </div>

      <div className="rounded-lg border p-4 text-sm">
        <p className="mb-2 font-medium">Impuestos DGII (automático, exentos de ITBIS)</p>
        <div className="grid gap-2 md:grid-cols-4">
          <p className="flex justify-between"><span className="text-muted-foreground">Primera Placa (17% CIF)</span><b>{fmtMoneyDecimal(factura.placa, cur)}</b></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Marbete</span><b>{fmtMoneyDecimal(factura.marbete, cur)}</b></p>
          <p className="flex justify-between">
            <span className="text-muted-foreground">Emisiones CO2</span>
            <b>{extra > 0 ? <>{fmtMoneyDecimal(co2Preview, cur)} <span className="text-xs text-orange-600">(+{fmtMoneyDecimal(extra, cur)})</span></> : fmtMoneyDecimal(factura.co2, cur)}</b>
          </p>
          <p className="flex justify-between border-l pl-2">
            <span className="text-muted-foreground">Total a facturar</span>
            <b>{extra > 0 ? <>{fmtMoneyDecimal(totalPreview, cur)} <span className="text-xs text-orange-600">(+{fmtMoneyDecimal(extra, cur)})</span></> : fmtMoneyDecimal(factura.totalRedondo, cur)}</b>
          </p>
        </div>
        {!hasCif ? (
          <p className="mt-2 text-xs text-muted-foreground">El vehículo no tiene CIF/CO2 registrado: las tasas se calculan en 0. Completa el CIF en el inventario para calcularlas.</p>
        ) : null}
      </div>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear orden (borrador)"}</Button>
    </form>
  );
}
