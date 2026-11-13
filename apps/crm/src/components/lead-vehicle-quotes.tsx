"use client";

import Link from "next/link";
import { useActionState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { toast } from "sonner";
import type { CommercialVehicle, QuoteSnapshot } from "@/lib/lead-vehicle-quotes";
import { buildErpLeadHandoffHref, formatCommercialPrice } from "@/lib/lead-vehicle-quotes";
import {
  createLeadVehicleQuoteAction,
  updateLeadVehicleQuoteStatusAction,
  type QuoteActionResult
} from "@/app/(app)/leads/actions";

type Quote = {
  id: string;
  vehicle_snapshot: unknown;
  price: number;
  currency: "DOP" | "USD";
  conditions: string | null;
  valid_until: string;
  status: string;
  created_at: string;
};

const initialState: QuoteActionResult = {};
const statusLabels: Record<string, string> = {
  draft: "Borrador",
  sent: "Enviada",
  accepted: "Aceptada",
  rejected: "Rechazada"
};
const statusVariants: Record<string, "secondary" | "info" | "success" | "destructive"> = {
  draft: "secondary",
  sent: "info",
  accepted: "success",
  rejected: "destructive"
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
  allowActions,
  defaultValidUntil
}: {
  leadId: string;
  vehicles: CommercialVehicle[];
  quotes: Quote[];
  allowActions: boolean;
  defaultValidUntil: string;
}) {
  const [state, action, pending] = useActionState(createLeadVehicleQuoteAction.bind(null, leadId), initialState);
  const router = useRouter();

  useEffect(() => {
    if (state.quoteId) router.refresh();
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
            return (
              <li key={quote.id} className="rounded-lg border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold">{vehicle.year ?? ""} {vehicle.make} {vehicle.model}</h3>
                      <Badge variant={statusVariants[quote.status] ?? "secondary"}>{statusLabels[quote.status] ?? quote.status}</Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">Stock {vehicle.stock_no} · {vehicle.mileage.toLocaleString("es-DO")} km · válida hasta {quoteDate(quote.valid_until)}</p>
                  </div>
                  <p className="text-lg font-semibold tabular-nums">{formatCommercialPrice(quote.price, quote.currency)}</p>
                </div>
                {quote.conditions ? <p className="mt-3 whitespace-pre-wrap text-sm">{quote.conditions}</p> : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button asChild size="sm" variant="outline"><Link href={`/api/quotes/${quote.id}/pdf`}>Descargar PDF</Link></Button>
                  {quote.status === "accepted" ? (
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
                  <QuoteStatusActions quote={quote} allowActions={allowActions} />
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
