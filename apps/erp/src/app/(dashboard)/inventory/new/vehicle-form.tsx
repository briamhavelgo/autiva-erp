"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createVehicleAction, type ActionResult } from "../actions";
import { ImageUploader } from "@/components/image-uploader";

const initialState: ActionResult = {};

type VehicleFormData = {
  id?: string; stock_no: string; vin: string; make: string; model: string; year: number | null;
  color: string | null; mileage: number; engine: string | null; transmission: string | null;
  status: string; source: string; lot_number: string | null; acquired_at: string | null;
  location: string | null; purchase_price: number | null; purchase_currency: string;
  cif_usd: number | null; co2_g_km: number | null; list_price: number | null;
  list_currency: string; description: string | null; photos?: string[];
};

export function VehicleForm({ vehicle, editAction }: { vehicle?: VehicleFormData; editAction?: typeof createVehicleAction }) {
  const [state, action, pending] = useActionState(editAction ?? createVehicleAction, initialState);

  return (
    <form action={action} className="space-y-6">
      {vehicle?.id ? <input type="hidden" name="vehicle_id" value={vehicle.id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="stock_no">Stock *</Label>
          <Input id="stock_no" name="stock_no" placeholder="A-0004" defaultValue={vehicle?.stock_no} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="vin">VIN *</Label>
          <Input id="vin" name="vin" placeholder="1HGCM82633A004352" maxLength={17} defaultValue={vehicle?.vin} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="make">Marca *</Label>
          <Input id="make" name="make" placeholder="Toyota" defaultValue={vehicle?.make} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="model">Modelo *</Label>
          <Input id="model" name="model" placeholder="Corolla" defaultValue={vehicle?.model} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="year">Año</Label>
          <Input id="year" name="year" type="number" min={1900} max={2100} defaultValue={vehicle?.year ?? undefined} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="color">Color</Label>
          <Input id="color" name="color" defaultValue={vehicle?.color ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="mileage">Millaje (km)</Label>
          <Input id="mileage" name="mileage" type="number" min={0} defaultValue={vehicle?.mileage ?? 0} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="engine">Motor</Label>
          <Input id="engine" name="engine" placeholder="2.0 L" defaultValue={vehicle?.engine ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="transmission">Transmisión</Label>
          <Input id="transmission" name="transmission" placeholder="Automática" defaultValue={vehicle?.transmission ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="status">Estado</Label>
            <Select name="status" defaultValue={vehicle?.status ?? "available"}>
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
            <Select name="source" defaultValue={vehicle?.source ?? "purchase"}>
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
          <Input id="lot_number" name="lot_number" placeholder="39201764" defaultValue={vehicle?.lot_number ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="acquired_at">Fecha de adquisición</Label>
          <Input id="acquired_at" name="acquired_at" type="date" defaultValue={vehicle?.acquired_at ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="location">Ubicación</Label>
          <Input id="location" name="location" placeholder="Patio principal" defaultValue={vehicle?.location ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="purchase_price">Costo de compra</Label>
          <Input id="purchase_price" name="purchase_price" type="number" min={0} step="0.01" defaultValue={vehicle?.purchase_price ?? undefined} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="purchase_currency">Moneda de compra</Label>
            <Select name="purchase_currency" defaultValue={vehicle?.purchase_currency ?? "USD"}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cif_usd">CIF (USD)</Label>
          <Input id="cif_usd" name="cif_usd" type="number" min={0} step="0.01" placeholder="Costo + seguro + flete (aduana)" defaultValue={vehicle?.cif_usd ?? undefined} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="co2_g_km">Emisiones CO2 (g/km)</Label>
          <Input id="co2_g_km" name="co2_g_km" type="number" min={0} placeholder="De la ficha técnica" defaultValue={vehicle?.co2_g_km ?? undefined} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="list_price">Precio de lista</Label>
          <Input id="list_price" name="list_price" type="number" min={0} step="0.01" defaultValue={vehicle?.list_price ?? undefined} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="list_currency">Moneda de lista</Label>
            <Select name="list_currency" defaultValue={vehicle?.list_currency ?? "DOP"}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="DOP">DOP</SelectItem>
              <SelectItem value="USD">USD</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <ImageUploader existingPhotos={vehicle?.photos} maxPhotos={5} />

      <div className="grid gap-2">
        <Label htmlFor="description">Descripción</Label>
        <Textarea id="description" name="description" rows={3} defaultValue={vehicle?.description ?? ""} />
      </div>

      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>{pending ? "Guardando…" : vehicle ? "Actualizar vehículo" : "Guardar vehículo"}</Button>
        {!vehicle ? <Button type="reset" variant="outline">Limpiar</Button> : null}
      </div>
    </form>
  );
}
