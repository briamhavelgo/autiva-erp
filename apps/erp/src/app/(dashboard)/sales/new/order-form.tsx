"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { Button, Checkbox, HelpTooltip, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createSaleOrderAction, getCustomerDocAction, type ActionResult } from "../actions";
import { formatCedula, fmtMoney, fmtMoneyDecimal } from "@/lib/format";
import { calcularFacturaDgii, calcularImpuestosVehiculo } from "@/lib/dgii-tax";
import { HelpLabel } from "@/components/help-label";
import { REFERENCE_LINKS } from "@/lib/reference-links";

const initialState: ActionResult = {};

function formatCustomerDoc(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.length > 9 || value.includes("-") ? formatCedula(value) : digits;
}

interface VehicleOption {
  id: string;
  label: string;
  source: string;
  cif_usd: number | null;
  cif_exchange_rate?: number | null;
  co2_g_km: number | null;
  placa_amount?: number | null;
  placa_currency?: string;
  marbete_amount?: number | null;
  co2_amount?: number | null;
  co2_currency?: string;
  year: number | null;
  list_price: number | null;
  list_currency: string;
}

interface Props {
  customers: { id: string; full_name: string }[];
  vehicles: VehicleOption[];
  salespeople: { id: string; full_name: string }[];
}

export function OrderForm({ customers, vehicles, salespeople }: Props) {
  const [state, action, pending] = useActionState(createSaleOrderAction, initialState);
  const [vehicleId, setVehicleId] = useState("");
  const [listPrice, setListPrice] = useState(0);
  const [tasaCambio, setTasaCambio] = useState<number | undefined>(undefined);
  const [saleCurrency, setSaleCurrency] = useState("DOP");
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().slice(0, 10));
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
    const selected = vehicles.find((v) => v.id === id);
    if (selected) {
      setListPrice(selected.list_price ?? 0);
      setSaleCurrency(selected.list_currency || "DOP");
      if (selected.cif_exchange_rate) {
        setTasaCambio(selected.cif_exchange_rate);
      }
    }
  };

  const isFinanced = saleType === "financed";
  const handleSaleTypeChange = (value: string) => {
    setSaleType(value);
    setPaymentMethod(value === "cash" ? "efectivo" : "financiamiento");
    if (value === "cash") {
      setDownPayment(vehicle?.source === "dealer_purchase" ? listPrice + taxes.totalTasas : listPrice);
      setFinancedManual(0);
    }
  };

  // Cálculo de tasas del vehículo (en moneda de venta)
  const taxes = useMemo(() => {
    if (!vehicle) {
      return { placa: 0, marbete: 0, co2: 0, totalTasas: 0 };
    }

    const cur = saleCurrency as "DOP" | "USD";
    const tasa = tasaCambio || (vehicle.cif_exchange_rate ?? 0);

    if (vehicle.source === "dealer_purchase") {
      const calc = calcularFacturaDgii({
        cifUsd: null,
        tasaCambio: tasa,
        co2GPerKm: null,
        anioFabricacion: vehicle.year,
        anioActual: new Date().getFullYear(),
        precioVenta: 0,
        moneda: cur,
        tasasGuardadas: {
          placa: { amount: vehicle.placa_amount, currency: (vehicle.placa_currency || "DOP") as "DOP" | "USD" },
          marbete: { amount: vehicle.marbete_amount, currency: "DOP" },
          co2: { amount: vehicle.co2_amount, currency: (vehicle.co2_currency || "DOP") as "DOP" | "USD" }
        }
      });
      return { placa: calc.placa, marbete: calc.marbete, co2: calc.co2, totalTasas: Math.round((calc.placa + calc.marbete + calc.co2) * 100) / 100 };
    }

    // Si el vehículo ya tiene los impuestos precalculados en DOP
    let placaDop = vehicle.placa_amount ?? 0;
    let marbeteDop = vehicle.marbete_amount ?? 0;
    let co2Dop = vehicle.co2_amount ?? 0;

    if (!placaDop && !marbeteDop && !co2Dop && (vehicle.cif_usd || vehicle.year)) {
      const calc = calcularImpuestosVehiculo({
        cifUsd: vehicle.cif_usd,
        tasaCambio: tasa,
        co2GPerKm: vehicle.co2_g_km,
        anioFabricacion: vehicle.year,
        monedaLista: "DOP"
      });
      placaDop = calc.placa;
      marbeteDop = calc.marbete;
      co2Dop = calc.co2;
    }

    if (cur === "USD" && tasa > 0) {
      const placa = Math.round((placaDop / tasa) * 100) / 100;
      const marbete = Math.round((marbeteDop / tasa) * 100) / 100;
      const co2 = Math.round((co2Dop / tasa) * 100) / 100;
      return { placa, marbete, co2, totalTasas: Math.round((placa + marbete + co2) * 100) / 100 };
    }

    const totalTasas = Math.round((placaDop + marbeteDop + co2Dop) * 100) / 100;
    return { placa: placaDop, marbete: marbeteDop, co2: co2Dop, totalTasas };
  }, [vehicle, saleCurrency, tasaCambio]);

  // En importados se quitan las tasas del precio público; en compras a dealer ya se guardó limpio.
  const precioVentaLimpio = vehicle?.source === "dealer_purchase"
    ? listPrice
    : Math.max(0, Math.round((listPrice - taxes.totalTasas) * 100) / 100);
  const baseImponible = Math.round((precioVentaLimpio / 1.18) * 100) / 100;
  const itbisVehiculo = Math.round((baseImponible * 0.18) * 100) / 100;

  // Financiamiento
  const cur = saleCurrency as "DOP" | "USD";
  const totalBeforeExtra = vehicle?.source === "dealer_purchase" ? listPrice + taxes.totalTasas : listPrice;
  const autoFinanced = isFinanced ? Math.max(0, totalBeforeExtra - downPayment) : 0;
  const financedInput = isFinanced ? (financedManual !== null ? financedManual : autoFinanced) : 0;
  const extraFinanced = isFinanced ? Math.max(0, financedInput - autoFinanced) : 0;
  const co2ConExtra = taxes.co2 + extraFinanced;
  const totalFactura = totalBeforeExtra + extraFinanced;

  return (
    <form action={action} className="space-y-6">
      {/* Campos ocultos enviados a la Server Action */}
      <input type="hidden" name="sale_price" value={precioVentaLimpio} />
      <input type="hidden" name="placa_amount" value={taxes.placa} />
      <input type="hidden" name="marbete_amount" value={taxes.marbete} />
      <input type="hidden" name="co2_amount" value={co2ConExtra} />

      <div className="grid gap-4 md:grid-cols-2">
        {/* 1. Cliente y Documentos Fiscales */}
        <div className="grid gap-2">
           <HelpLabel help="Cliente que realiza la compra y a cuyo nombre se registrará la orden.">Cliente *</HelpLabel>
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
           <HelpLabel help="Vehículo disponible del inventario que se está vendiendo.">Vehículo *</HelpLabel>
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
           <HelpLabel help="Selecciona B01 para una empresa con crédito fiscal o B02 para una persona física/venta de consumo." href={REFERENCE_LINKS.ncfTypes} linkLabel="Consultar tipos de NCF en DGII">Tipo de facturación *</HelpLabel>
          <Select name="ncf_type" value={ncfType} onValueChange={setNcfType}>
            <SelectTrigger><SelectValue placeholder="Selecciona tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="B01">B01 — Crédito Fiscal (empresa)</SelectItem>
              <SelectItem value="B02">B02 — Consumo (persona)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Cédula dominicana del comprador persona o RNC del comprador empresa. Se valida y se cifra al guardarse." href={REFERENCE_LINKS.cedula} linkLabel="Consultar documentos en DGII">Documento fiscal (cédula/RNC)</HelpLabel>
          <Input
            name="customer_doc"
            value={customerDoc}
            onChange={(e) => setCustomerDoc(formatCustomerDoc(e.target.value))}
            placeholder="000-1234567-8 o 131234567"
          />
          {customerDoc ? (
            <p className={customerDocVerified ? "text-xs text-emerald-600 dark:text-emerald-400" : "text-xs text-amber-600 dark:text-amber-400"}>
              {customerDocVerified ? "Documento verificado" : "Documento pendiente de verificación"}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            <Checkbox id="save_doc_to_customer" checked={saveDoc} onCheckedChange={(v) => setSaveDoc(Boolean(v))} />
             <Label htmlFor="save_doc_to_customer" className="text-xs text-muted-foreground">Guardar documento en la ficha del cliente</Label>
             <HelpTooltip text="Si está activo, el documento capturado también actualizará la ficha del cliente seleccionado." />
          </div>
          <input type="hidden" name="save_doc_to_customer" value={saveDoc ? "on" : ""} />
        </div>

        {/* 2. Precios y Condiciones Comerciales */}
        <div className="grid gap-2">
           <HelpLabel htmlFor="list_price" help="Precio total que pagará el cliente por el vehículo. Incluye ITBIS; las tasas se desglosan en el resumen fiscal." href={REFERENCE_LINKS.itbis} linkLabel="Consultar ITBIS en DGII">{vehicle?.source === "dealer_purchase" ? "Precio del vehículo (con ITBIS) *" : "Precio de lista (Público total) *"}</HelpLabel>
          <Input
            id="list_price"
            name="list_price"
            type="number"
            min={1}
            step="0.01"
            required
            value={listPrice || ""}
            onChange={(e) => setListPrice(Number(e.target.value))}
          />
          <p className="text-xs text-muted-foreground">
            Precio de venta del vehículo (con ITBIS): <b>{fmtMoney(precioVentaLimpio, cur)}</b>
          </p>
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Moneda en la que se cotiza y factura la venta.">Moneda de la venta</HelpLabel>
          <Select name="sale_currency" value={saleCurrency} onValueChange={setSaleCurrency}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="tasa_cambio" help="Pesos dominicanos por cada dólar usados para expresar el equivalente fiscal y convertir las tasas cuando la venta es en USD." href={REFERENCE_LINKS.bancoCentral} linkLabel="Consultar Banco Central">Tasa de cambio USD→DOP</HelpLabel>
          <Input
            id="tasa_cambio"
            name="tasa_cambio"
            type="number"
            min={0}
            step="0.0001"
            value={tasaCambio ?? ""}
            onChange={(e) => setTasaCambio(e.target.value ? Number(e.target.value) : undefined)}
            placeholder="Ej. 60.2500"
          />
          <p className="text-xs text-muted-foreground">Heredada del Banco Central en la importación del vehículo.</p>
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="sale_date" help="Fecha en que se formaliza la venta y se crea la orden.">Fecha de venta *</HelpLabel>
          <Input
            id="sale_date"
            name="sale_date"
            type="date"
            required
            value={saleDate}
            onChange={(e) => setSaleDate(e.target.value)}
          />
        </div>

        <div className="grid gap-2">
           <HelpLabel help="Contado registra el pago completo; financiamiento registra una cuota inicial y un monto pendiente.">Tipo de venta *</HelpLabel>
          <Select name="sale_type" value={saleType} onValueChange={handleSaleTypeChange}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="financed">Financiamiento</SelectItem>
              <SelectItem value="cash">Contado (pago completo)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="down_payment" help="Monto que el cliente paga al inicio. Reduce el monto que queda financiado.">Cuota inicial</HelpLabel>
          <Input
            id="down_payment"
            name="down_payment"
            type="number"
            min={0}
            step="0.01"
            value={downPayment || ""}
            onChange={(e) => setDownPayment(Number(e.target.value))}
          />
        </div>

        {isFinanced ? (
          <>
            <div className="grid gap-2">
               <HelpLabel htmlFor="financed_amount" help="Monto que financiará la institución. El valor sugerido es el precio total menos la cuota inicial; cualquier excedente se registra como CO2 adicional según la regla del negocio.">Monto a financiar *</HelpLabel>
              <Input
                id="financed_amount"
                name="financed_amount"
                type="number"
                min={0}
                step="0.01"
                value={financedManual !== null ? financedManual : (autoFinanced > 0 ? autoFinanced : "")}
                onChange={(e) => setFinancedManual(Number(e.target.value) || 0)}
              />
              <p className="text-xs text-muted-foreground">
                Sugerido: {fmtMoney(autoFinanced, cur)} (Precio Lista − Inicial). {extraFinanced > 0 ? `Excedente financiado: +${fmtMoney(extraFinanced, cur)} sumado a CO2.` : ""}
              </p>
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="financing_institution" help="Banco o financiera que otorga el crédito al cliente.">Institución financiera</HelpLabel>
              <Input id="financing_institution" name="financing_institution" type="text" placeholder="Banco, financiera…" />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="term_months" help="Cantidad de meses pactados para pagar el financiamiento.">Plazo (meses)</HelpLabel>
              <Input id="term_months" name="term_months" type="number" min={0} defaultValue={0} />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="interest_rate" help="Tasa de interés anual indicada por la institución financiera.">Tasa anual (%)</HelpLabel>
              <Input id="interest_rate" name="interest_rate" type="number" min={0} step="0.01" defaultValue={0} />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="due_date" help="Fecha límite para el pago asociado a la orden financiada.">Fecha límite de pago *</HelpLabel>
              <Input id="due_date" name="due_date" type="date" required={isFinanced} />
            </div>
          </>
        ) : (
          <input type="hidden" name="financed_amount" value="0" />
        )}

        <div className="grid gap-2">
           <HelpLabel help="Vendedor responsable de la operación. Se utiliza para trazabilidad y comisiones.">Vendedor</HelpLabel>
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
           <HelpLabel help="Medio usado para recibir el pago: financiamiento, transferencia, efectivo, tarjeta o cheque.">Forma de pago</HelpLabel>
          <Select name="payment_method" value={paymentMethod} onValueChange={setPaymentMethod}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="financiamiento">Financiamiento</SelectItem>
              <SelectItem value="transferencia">Transferencia</SelectItem>
              <SelectItem value="efectivo">Efectivo</SelectItem>
              <SelectItem value="tarjeta">Tarjeta</SelectItem>
              <SelectItem value="cheque">Cheque</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-2">
           <HelpLabel htmlFor="bank_origin_destination" help="Nombre del banco desde donde sale o hacia donde llega el dinero. Es necesario para transferencias y cheques.">Banco origen/destino</HelpLabel>
          <Input id="bank_origin_destination" name="bank_origin_destination" placeholder="Requerido para transferencia o cheque" />
        </div>

        <div className="grid gap-2 md:col-span-2">
           <HelpLabel htmlFor="notes" help="Notas comerciales que deben quedar asociadas a la orden y pueden aparecer en la factura.">Notas comerciales</HelpLabel>
          <Textarea id="notes" name="notes" rows={2} placeholder="Notas que aparecerán en la factura" />
        </div>
      </div>

      {/* Resumen Fiscal y Facturación NCF */}
      <div className="rounded-lg border bg-card/60 p-4 text-sm shadow-sm space-y-3">
        <h4 className="font-semibold">Resumen de Facturación e Impuestos DGII</h4>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <p className="flex justify-between border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Primera Placa</span>
            <b>{fmtMoneyDecimal(taxes.placa, cur)}</b>
          </p>
          <p className="flex justify-between border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Marbete</span>
            <b>{fmtMoneyDecimal(taxes.marbete, cur)}</b>
          </p>
          <p className="flex justify-between border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Emisiones CO2</span>
            <b>
              {extraFinanced > 0 ? (
                <span>{fmtMoneyDecimal(co2ConExtra, cur)} <span className="text-xs text-amber-600">(+{fmtMoneyDecimal(extraFinanced, cur)})</span></span>
              ) : (
                fmtMoneyDecimal(taxes.co2, cur)
              )}
            </b>
          </p>
          <p className="flex justify-between border-b pb-1 sm:border-0 sm:pb-0">
            <span className="text-muted-foreground">Vehículo (con ITBIS)</span>
            <span className="text-right">
              <b className="text-emerald-600 dark:text-emerald-400 block">{fmtMoneyDecimal(precioVentaLimpio, cur)}</b>
              <span className="text-[10px] text-muted-foreground block font-normal">Base {fmtMoney(baseImponible, cur)} + ITBIS {fmtMoney(itbisVehiculo, cur)}</span>
            </span>
          </p>
        </div>

        <div className="border-t pt-2 flex flex-wrap items-center justify-between font-medium">
          <span className="text-muted-foreground">
            Total Factura (= Vehículo + tasas{extraFinanced > 0 ? " + extra financiado" : ""}):
          </span>
          <span className="text-base font-bold text-primary">
            {fmtMoney(totalFactura, cur)}
          </span>
        </div>

        {cur === "USD" && typeof tasaCambio === "number" && tasaCambio > 0 ? (
          <div className="rounded-md bg-muted/60 border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-1">
            <span className="text-muted-foreground">
              Equivalente fiscal oficial DGII (Tasa Banco Central: RD$ {tasaCambio.toFixed(4)}):
            </span>
            <b className="text-foreground font-semibold">
              RD$ {fmtMoney(totalFactura * tasaCambio, "DOP")}
            </b>
          </div>
        ) : null}
      </div>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear orden (borrador)"}</Button>
    </form>
  );
}
