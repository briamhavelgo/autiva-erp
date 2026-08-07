"use client";

import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@eltanque/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  createAuctionAction, createConsignmentAction, createPurchaseOrderAction, createSupplierAction
} from "./actions";

export function SupplierForm() {
  const { submit, pending } = useToastAction(createSupplierAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1"><Label htmlFor="sup-name">Nombre *</Label><Input id="sup-name" name="name" required /></div>
      <div className="grid gap-1"><Label htmlFor="sup-rnc">RNC</Label><Input id="sup-rnc" name="rnc" /></div>
      <div className="grid gap-1"><Label htmlFor="sup-phone">Teléfono</Label><Input id="sup-phone" name="phone" /></div>
      <div className="grid gap-1"><Label htmlFor="sup-email">Email</Label><Input id="sup-email" name="email" /></div>
      <div className="flex items-center gap-2 md:col-span-2">
        <input id="sup-auction" name="is_auction" type="checkbox" className="h-4 w-4 rounded border-primary" />
        <Label htmlFor="sup-auction">Es casa de subasta</Label>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Guardar proveedor</Button></div>
    </form>
  );
}

export function PurchaseOrderForm({ suppliers }: { suppliers: { id: string; name: string }[] }) {
  const { submit, pending } = useToastAction(createPurchaseOrderAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1">
        <Label>Proveedor *</Label>
        <Select name="supplier_id" required>
          <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {suppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="po-total">Total *</Label><Input id="po-total" name="total" type="number" min={1} step="0.01" required /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="USD">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Crear orden</Button></div>
    </form>
  );
}

export function AuctionForm() {
  const { submit, pending } = useToastAction(createAuctionAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1">
        <Label>Plataforma</Label>
        <Select name="venue" defaultValue="Copart">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="Copart">Copart</SelectItem><SelectItem value="Manheim">Manheim</SelectItem><SelectItem value="other">Otra</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="auc-ext">ID externo</Label><Input id="auc-ext" name="external_id" /></div>
      <div className="grid gap-1"><Label htmlFor="auc-lot">Lote</Label><Input id="auc-lot" name="lot_number" /></div>
      <div className="grid gap-1"><Label htmlFor="auc-bid">Oferta (USD)</Label><Input id="auc-bid" name="bid_amount" type="number" min={0} step="0.01" /></div>
      <div className="grid gap-1"><Label htmlFor="auc-date">Fecha subasta</Label><Input id="auc-date" name="auction_date" type="date" /></div>
      <div className="grid gap-1">
        <Label>Moneda</Label>
        <Select name="currency" defaultValue="USD">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Registrar subasta</Button></div>
    </form>
  );
}

export function ConsignmentForm({ vehicles }: { vehicles: { id: string; label: string }[] }) {
  const { submit, pending } = useToastAction(createConsignmentAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1">
        <Label>Vehículo *</Label>
        <Select name="vehicle_id" required>
          <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {vehicles.map((v) => <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="con-owner">Propietario *</Label><Input id="con-owner" name="owner_name" required /></div>
      <div className="grid gap-1"><Label htmlFor="con-phone">Teléfono</Label><Input id="con-phone" name="owner_phone" /></div>
      <div className="grid gap-1"><Label htmlFor="con-rate">Comisión (%)</Label><Input id="con-rate" name="commission_rate" type="number" defaultValue={10} /></div>
      <div className="grid gap-1"><Label htmlFor="con-sellby">Vender antes de</Label><Input id="con-sellby" name="sell_by" type="date" /></div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Registrar consignación</Button></div>
    </form>
  );
}
