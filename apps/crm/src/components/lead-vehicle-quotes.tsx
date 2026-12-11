"use client";

import Link from "next/link";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { toast } from "sonner";
import type { CommercialVehicle, QuoteSnapshot } from "@/lib/lead-vehicle-quotes";
import { QUOTE_PAYMENT_FORMS, buildErpLeadHandoffHref, buildErpSaleHref, effectiveQuoteStatus, estimatedQuoteTotal, formatCommercialPrice, parseQuoteCharges, santoDomingoDate, sumQuoteCharges } from "@/lib/lead-vehicle-quotes";
import {
  createLeadVehicleQuoteAction,
  updateLeadVehicleQuoteStatusAction,
  type QuoteActionResult
} from "@/app/(app)/leads/actions";

type Quote = {
  id: string;
  quote_no: string;
  vehicle_snapshot: unknown;
  price: number;
  currency: "DOP" | "USD";
  conditions: string | null;
  valid_until: string;
  status: string;
  created_at: string;
  charges: unknown;
  payment_form: string | null;
  payment_details: string | null;
};

type ChargeRow = { concept: string; amount: string; currency: "DOP" | "USD" };

const initialState: QuoteActionResult = {};
const statusLabels: Record<string, string> = {
  draft: "Borrador",
  sent: "Enviada",
  accepted: "Aceptada",
  rejected: "Rechazada",
  converted: "Convertida a venta",
  expired: "Vencida"
};
const statusVariants: Record<string, "secondary" | "info" | "success" | "destructive"> = {
  draft: "secondary",
  sent: "info",
  accepted: "success",
  rejected: "destructive",
  converted: "success",
  expired: "secondary"
};

function quoteDate(value: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(`${value}T00:00:00.000Z`));
}

function QuoteStatusActions({ quote, allowActions }: { quote: Quote; allowActions: boolean }) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const changeStatus = (status: "sent" | "accepted" | "rejected") => startTransition(async () => {
    const result = await updateLeadVehicleQuoteStatusAction(quote.id, status);
    if (result.error) toast.error(result.error);
    else {
      toast.success(result.success);
      router.refresh();
    }
  });

  if (!allowActions) return null;
  return quote.status === "draft" ? (
    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => changeStatus("sent")}>
      {pending ? "Actualizando…" : "Marcar enviada"}
    </Button>
  ) : quote.status === "sent" ? (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={pending} onClick={() => changeStatus("accepted")}>Aceptada</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => changeStatus("rejected")}>Rechazada</Button>
    </div>
  ) : null;
}

export function LeadVehicleQuotes({
  leadId,
  vehicles,
  quotes,
  saleOrders = [],
  allowActions,
  defaultValidUntil
}: {
  leadId: string;
  vehicles: CommercialVehicle[];
  quotes: Quote[];
  saleOrders?: { id: string; order_no: string; lead_quote_id: string }[];
  allowActions: boolean;
  defaultValidUntil: string;
}) {
  const [state, action, pending] = useActionState(createLeadVehicleQuoteAction.bind(null, leadId), initialState);
  const router = useRouter();
  const today = santoDomingoDate();
  const [chargeRows, setChargeRows] = useState<ChargeRow[]>([]);
  const updateChargeRow = (index: number, patch: Partial<ChargeRow>) =>
    setChargeRows((rows) => rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
  const chargesPayload = JSON.stringify(
    chargeRows
      .filter((row) => row.concept.trim() !== "" || row.amount.trim() !== "")
      .map((row) => ({ concept: row.concept.trim(), amount: row.amount.trim() === "" ? null : Number(row.amount), currency: row.currency }))
  );

  useEffect(() => {
    if (state.quoteId) {
      router.refresh();
      setChargeRows([]);
    }
  }, [router, state.quoteId]);

  return (
    <section className="space-y-4" aria-labelledby="quotes-title">
      <div>
        <h2 id="quotes-title" className="text-lg font-semibold">Vehículos de interés y cotizaciones</h2>
        <p className="text-sm text-muted-foreground">Cada cotización conserva el precio, moneda y condiciones al crearla. No reserva la unidad ni inicia una venta.</p>
      </div>

      {allowActions ? (
        <form action={action} className="grid gap-3 rounded-lg border bg-muted/20 p-4 md:grid-cols-[minmax(0,1fr)_12rem]">
          <div className="grid gap-2">
            <Label htmlFor="quote-vehicle">Vehículo disponible</Label>
            <Select name="vehicle_id" defaultValue={vehicles[0]?.id} required>
              <SelectTrigger id="quote-vehicle"><SelectValue placeholder="Selecciona una unidad" /></SelectTrigger>
              <SelectContent>
                {vehicles.map((vehicle) => (
                  <SelectItem key={vehicle.id} value={vehicle.id}>
                    {vehicle.year ?? "Año s/d"} {vehicle.make} {vehicle.model} · {vehicle.stock_no}{vehicle.is_consigned ? " · Consignada" : ""} · {vehicle.list_price == null ? "Precio no definido" : formatCommercialPrice(vehicle.list_price, vehicle.list_currency)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="quote-valid-until">Válida hasta</Label>
            <Input id="quote-valid-until" name="valid_until" type="date" min={defaultValidUntil} defaultValue={defaultValidUntil} required />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="quote-conditions">Condiciones comerciales</Label>
            <textarea
              id="quote-conditions"
              name="conditions"
              maxLength={2000}
              rows={2}
              placeholder="Ej.: precio sujeto a disponibilidad; gastos de traspaso no incluidos."
              className="flex min-h-20 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="quote-payment-form">Forma de pago</Label>
            <Select name="payment_form" required>
              <SelectTrigger id="quote-payment-form"><SelectValue placeholder="Selecciona la forma de pago" /></SelectTrigger>
              <SelectContent>
                {Object.entries(QUOTE_PAYMENT_FORMS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="quote-payment-details">Detalle de la forma de pago</Label>
            <Input id="quote-payment-details" name="payment_details" maxLength={500} placeholder="Ej.: inicial de 20 %, 48 meses" />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>Cargos estimados</Label>
              <Button type="button" size="sm" variant="outline" disabled={chargeRows.length >= 12} onClick={() => setChargeRows((rows) => [...rows, { concept: "", amount: "", currency: "DOP" }])}>
                Agregar cargo
              </Button>
            </div>
            <input type="hidden" name="charges" value={chargesPayload} />
            {chargeRows.map((row, index) => (
              <div key={index} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_6rem_auto]">
                <Input aria-label={`Concepto del cargo ${index + 1}`} value={row.concept} maxLength={80} placeholder="Ej.: Placa, marbete, traspaso" onChange={(event) => updateChargeRow(index, { concept: event.target.value })} />
                <Input aria-label={`Monto del cargo ${index + 1}`} type="number" inputMode="decimal" min={0} step="0.01" value={row.amount} placeholder="0.00" onChange={(event) => updateChargeRow(index, { amount: event.target.value })} />
                <select
                  aria-label={`Moneda del cargo ${index + 1}`}
                  value={row.currency}
                  onChange={(event) => updateChargeRow(index, { currency: event.target.value === "USD" ? "USD" : "DOP" })}
                  className="h-9 rounded-md border border-input bg-transparent px-2 text-sm"
                >
                  <option value="DOP">DOP</option>
                  <option value="USD">USD</option>
                </select>
                <Button type="button" size="sm" variant="ghost" onClick={() => setChargeRows((rows) => rows.filter((_, position) => position !== index))}>Quitar</Button>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Los cargos son estimados y así lo indica el PDF; se confirman al formalizar la venta en el ERP.</p>
          </div>
          {state.error ? <p role="alert" className="text-sm font-medium text-destructive md:col-span-2">{state.error}</p> : null}
          {state.success ? <p role="status" className="text-sm font-medium text-success md:col-span-2">{state.success}</p> : null}
          <p className="text-xs text-muted-foreground md:col-span-2">Documento comercial no fiscal. Aceptar una cotización no crea una orden ni reserva el vehículo.</p>
          <div className="flex flex-wrap items-center gap-2 md:col-span-2">
            <Button type="submit" disabled={pending || vehicles.length === 0}>
              {pending ? "Creando…" : "Crear cotización"}
            </Button>
            {state.quoteId ? <Button asChild variant="outline"><Link href={`/api/quotes/${state.quoteId}/pdf`}>Descargar PDF</Link></Button> : null}
            {vehicles.length === 0 ? <span className="text-sm text-muted-foreground">No hay vehículos disponibles para cotizar.</span> : null}
          </div>
        </form>
      ) : null}

      {quotes.length ? (
        <ul className="space-y-3">
          {quotes.map((quote) => {
            const vehicle = quote.vehicle_snapshot as QuoteSnapshot;
            const charges = parseQuoteCharges(quote.charges);
            const estimatedTotal = estimatedQuoteTotal(quote.price, quote.currency, charges);
            const saleOrder = saleOrders.find((order) => order.lead_quote_id === quote.id);
            const status = effectiveQuoteStatus(quote.status, quote.valid_until, today);
            return (
              <li key={quote.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{quote.quote_no}</span>
                      <h3 className="font-semibold">{vehicle.year ?? ""} {vehicle.make} {vehicle.model}</h3>
                      <Badge variant={statusVariants[status] ?? "secondary"}>{statusLabels[status] ?? status}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">Stock {vehicle.stock_no} · {vehicle.mileage.toLocaleString("es-DO")} km · válida hasta {quoteDate(quote.valid_until)}</p>
                  </div>
                  <p className="text-lg font-semibold tabular-nums">{formatCommercialPrice(quote.price, quote.currency)}</p>
                </div>
                {charges.length ? (
                  <div className="mt-3 text-sm">
                    <p className="font-medium">Cargos estimados</p>
                    <ul className="text-muted-foreground">
                      {charges.map((charge, index) => (
                        <li key={`${charge.concept}-${index}`} className="flex justify-between gap-3">
                          <span>{charge.concept}</span>
                          <span className="tabular-nums">{formatCommercialPrice(charge.amount, charge.currency)}</span>
                        </li>
                      ))}
                    </ul>
                    {sumQuoteCharges(charges).map(({ currency, total }) => (
                      <p key={currency} className="flex justify-between gap-3 font-medium"><span>Total de cargos ({currency})</span><span className="tabular-nums">{formatCommercialPrice(total, currency)}</span></p>
                    ))}
                    {estimatedTotal !== null ? <p className="flex justify-between gap-3 font-medium"><span>Precio más cargos estimados</span><span className="tabular-nums">{formatCommercialPrice(estimatedTotal, quote.currency)}</span></p> : null}
                  </div>
                ) : null}
                {quote.payment_form === "cash" || quote.payment_form === "financing" ? (
                  <p className="mt-3 text-sm"><span className="font-medium">Forma de pago:</span> {QUOTE_PAYMENT_FORMS[quote.payment_form]}{quote.payment_details ? ` · ${quote.payment_details}` : ""}</p>
                ) : null}
                {quote.conditions ? <p className="mt-3 whitespace-pre-wrap text-sm">{quote.conditions}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button asChild size="sm" variant="outline"><Link href={`/api/quotes/${quote.id}/pdf`}>Descargar PDF</Link></Button>
                  {saleOrder ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href={buildErpSaleHref(process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002", saleOrder.id)} target="_blank" rel="noreferrer">
                        Ver venta {saleOrder.order_no}
                      </Link>
                    </Button>
                  ) : null}
                  {status === "accepted" && !saleOrder ? (
                    <Button asChild size="sm">
                      <Link
                        href={buildErpLeadHandoffHref(process.env.NEXT_PUBLIC_ERP_URL ?? "http://localhost:3002", leadId, quote.id)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Continuar venta en ERP
                      </Link>
                    </Button>
                  ) : null}
                  <QuoteStatusActions quote={{ ...quote, status }} allowActions={allowActions} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed p-5 text-sm text-muted-foreground">Todavía no hay vehículos vinculados ni cotizaciones para este prospecto.</p>
      )}
    </section>
  );
}
