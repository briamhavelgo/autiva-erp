"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@eltanque/ui/components";
import { createSaleOrderAction, type ActionResult } from "../actions";

const initialState: ActionResult = {};

interface Props {
  customers: { id: string; full_name: string }[];
  vehicles: { id: string; label: string }[];
  salespeople: { id: string; full_name: string }[];
}

export function OrderForm({ customers, vehicles, salespeople }: Props) {
  const [state, action, pending] = useActionState(createSaleOrderAction, initialState);

  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label>Cliente *</Label>
          <Select name="customer_id" required>
            <SelectTrigger><SelectValue placeholder="Selecciona cliente" /></SelectTrigger>
            <SelectContent>
              {customers.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label>Vehículo *</Label>
          <Select name="vehicle_id" required>
            <SelectTrigger><SelectValue placeholder="Selecciona vehículo" /></SelectTrigger>
            <SelectContent>
              {vehicles.map((v) => (
                <SelectItem key={v.id} value={v.id}>{v.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sale_price">Precio de venta *</Label>
          <Input id="sale_price" name="sale_price" type="number" min={1} step="0.01" required />
        </div>
        <div className="grid gap-2">
          <Label>Moneda</Label>
          <Select name="sale_currency" defaultValue="DOP">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="down_payment">Cuota inicial</Label>
          <Input id="down_payment" name="down_payment" type="number" min={0} step="0.01" defaultValue={0} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="financed_amount">Monto financiado</Label>
          <Input id="financed_amount" name="financed_amount" type="number" min={0} step="0.01" defaultValue={0} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="term_months">Plazo (meses)</Label>
          <Input id="term_months" name="term_months" type="number" min={0} defaultValue={0} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="interest_rate">Tasa anual (%)</Label>
          <Input id="interest_rate" name="interest_rate" type="number" min={0} step="0.01" defaultValue={0} />
        </div>
        <div className="grid gap-2">
          <Label>Vendedor</Label>
          <Select name="salesperson_id">
            <SelectTrigger><SelectValue placeholder="Sin asignar" /></SelectTrigger>
            <SelectContent>
              {salespeople.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.full_name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="sale_date">Fecha de venta</Label>
          <Input id="sale_date" name="sale_date" type="date" />
        </div>
      </div>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Creando…" : "Crear orden (borrador)"}</Button>
    </form>
  );
}
