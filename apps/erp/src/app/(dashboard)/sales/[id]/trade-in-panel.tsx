"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtDate, fmtMoney } from "@/lib/format";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { registerTradeInAction } from "./trade-in-actions";

export interface TradeInView {
  id: string;
  vehicleLabel: string;
  ownerName: string;
  documentId: string;
  documentName: string;
  agreedValue: number;
  currency: "DOP" | "USD";
  receivedAt: string;
}

export interface TradeInVehicleOption {
  id: string;
  make: string;
  model: string;
  year: number | null;
  vin: string;
  stockNo: string;
}

export interface TradeInDocumentOption {
  id: string;
  name: string;
  saleDocumentCode: string | null;
}

export function SaleTradeInPanel({
  orderId,
  canEdit,
  tradeIn,
  orderStatus,
  vehicles,
  owners,
  documents,
  today
}: {
  orderId: string;
  canEdit: boolean;
  tradeIn: TradeInView | null;
  orderStatus: string;
  vehicles: TradeInVehicleOption[];
  owners: Array<{ id: string; fullName: string }>;
  documents: TradeInDocumentOption[];
  today: string;
}) {
  const [state, action, pending] = useActionState(registerTradeInAction, {});

  if (tradeIn) {
    return (
      <div className="space-y-3 text-sm">
        <dl className="grid gap-2 sm:grid-cols-2">
          <div><dt className="text-muted-foreground">Vehículo recibido</dt><dd className="font-medium">{tradeIn.vehicleLabel}</dd></div>
          <div><dt className="text-muted-foreground">Propietario / titular</dt><dd className="font-medium">{tradeIn.ownerName}</dd></div>
          <div><dt className="text-muted-foreground">Valor pactado</dt><dd className="font-medium">{fmtMoney(tradeIn.agreedValue, tradeIn.currency)}</dd></div>
          <div><dt className="text-muted-foreground">Fecha de recepción</dt><dd className="font-medium">{fmtDate(tradeIn.receivedAt)}</dd></div>
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground">Comprobante de adquisición</dt>
            <dd>
              <a className="font-medium underline-offset-4 hover:underline" href={`/api/documents/${tradeIn.documentId}`} target="_blank" rel="noreferrer">
                {tradeIn.documentName}
              </a>
            </dd>
          </div>
        </dl>
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          Venta con permuta registrada. La cancelación está bloqueada hasta que se apruebe la política de devolución de la unidad y de ajuste de inicial/saldos.
        </p>
      </div>
    );
  }

  if (!canEdit) {
    return <p className="text-sm text-muted-foreground">No tienes permiso para registrar una permuta en esta venta.</p>;
  }
  if (orderStatus !== "draft" && orderStatus !== "confirmed") {
    return <p className="text-sm text-muted-foreground">La permuta solo puede registrarse antes de facturar la venta.</p>;
  }
  if (documents.length === 0) {
    return <p className="text-sm text-muted-foreground">Adjunta primero el comprobante de adquisición en el expediente documental de la orden. La permuta no se registra sin soporte.</p>;
  }
  if (vehicles.length === 0 || owners.length === 0) {
    return <p className="text-sm text-muted-foreground">Registra el vehículo recibido y su propietario/titular antes de vincular la permuta.</p>;
  }

  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="order_id" value={orderId} />
      <div className="space-y-2">
        <Label htmlFor="trade-in-vehicle">Vehículo recibido</Label>
        <Select name="vehicle_id" required>
          <SelectTrigger id="trade-in-vehicle"><SelectValue placeholder="Selecciona la unidad recibida" /></SelectTrigger>
          <SelectContent>
            {vehicles.map((vehicle) => (
              <SelectItem key={vehicle.id} value={vehicle.id}>
                {vehicle.make} {vehicle.model} {vehicle.year ?? ""} · {vehicle.vin} · {vehicle.stockNo}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="trade-in-owner">Propietario / titular</Label>
        <Select name="owner_id" required>
          <SelectTrigger id="trade-in-owner"><SelectValue placeholder="Selecciona el titular" /></SelectTrigger>
          <SelectContent>
            {owners.map((owner) => <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2 sm:col-span-2">
        <Label htmlFor="trade-in-document">Comprobante de adquisición</Label>
        <Select name="document_id" required>
          <SelectTrigger id="trade-in-document"><SelectValue placeholder="Selecciona el documento del expediente" /></SelectTrigger>
          <SelectContent>
            {documents.map((document) => (
              <SelectItem key={document.id} value={document.id}>
                {document.saleDocumentCode ? `${SALE_DOCUMENT_LABELS[document.saleDocumentCode] ?? document.saleDocumentCode} · ` : ""}{document.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="trade-in-value">Valor pactado</Label>
        <Input id="trade-in-value" name="agreed_value" type="number" min="0.01" step="0.01" required placeholder="0.00" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label htmlFor="trade-in-currency">Moneda</Label>
          <Select name="currency" defaultValue="DOP">
            <SelectTrigger id="trade-in-currency"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="trade-in-date">Recepción</Label>
          <Input id="trade-in-date" name="received_at" type="date" defaultValue={today} required />
        </div>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Registrando..." : "Registrar permuta"}</Button>
        {state.error ? <p className="mt-2 text-sm text-destructive">{state.error}</p> : null}
        {state.success ? <p className="mt-2 text-sm text-muted-foreground">{state.success}</p> : null}
      </div>
    </form>
  );
}
