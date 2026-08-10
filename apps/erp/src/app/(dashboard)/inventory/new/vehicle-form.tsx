"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createVehicleAction, type ActionResult } from "../actions";

const initialState: ActionResult = {};

export function VehicleForm() {
  const [state, action, pending] = useActionState(createVehicleAction, initialState);

  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="stock_no">Stock *</Label>
          <Input id="stock_no" name="stock_no" placeholder="A-0004" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="vin">VIN *</Label>
          <Input id="vin" name="vin" placeholder="1HGCM82633A004352" maxLength={17} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="make">Marca *</Label>
          <Input id="make" name="make" placeholder="Toyota" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="model">Modelo *</Label>
          <Input id="model" name="model" placeholder="Corolla" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="year">Año</Label>
          <Input id="year" name="year" type="number" min={1900} max={2100} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="color">Color</Label>
          <Input id="color" name="color" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mileage">Millaje (km)</Label>
          <Input id="mileage" name="mileage" type="number" min={0} defaultValue={0} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="engine">Motor</Label>
          <Input id="engine" name="engine" placeholder="2.0 L" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="transmission">Transmisión</Label>
          <Input id="transmission" name="transmission" placeholder="Automática" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="status">Estado</Label>
          <Select name="status" defaultValue="available">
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
          <Select name="source" defaultValue="purchase">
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
          <Input id="lot_number" name="lot_number" placeholder="39201764" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="acquired_at">Fecha de adquisición</Label>
          <Input id="acquired_at" name="acquired_at" type="date" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="location">Ubicación</Label>
          <Input id="location" name="location" placeholder="Patio principal" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="purchase_price">Costo de compra</Label>
          <Input id="purchase_price" name="purchase_price" type="number" min={0} step="0.01" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="purchase_currency">Moneda de compra</Label>
          <Select name="purchase_currency" defaultValue="USD">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cif_usd">CIF (USD)</Label>
          <Input id="cif_usd" name="cif_usd" type="number" min={0} step="0.01" placeholder="Costo + seguro + flete (aduana)" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="co2_g_km">Emisiones CO2 (g/km)</Label>
          <Input id="co2_g_km" name="co2_g_km" type="number" min={0} placeholder="De la ficha técnica" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="list_price">Precio de lista</Label>
          <Input id="list_price" name="list_price" type="number" min={0} step="0.01" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="list_currency">Moneda de lista</Label>
          <Select name="list_currency" defaultValue="DOP">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="description">Descripción</Label>
        <Textarea id="description" name="description" rows={3} />
      </div>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar vehículo"}</Button>
        <Button type="reset" variant="outline">Limpiar</Button>
      </div>
    </form>
  );
}
