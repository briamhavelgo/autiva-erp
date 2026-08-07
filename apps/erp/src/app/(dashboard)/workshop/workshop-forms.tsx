"use client";

import { Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Button } from "@eltanque/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { addRepairItemAction, assignMechanicAction, createRepairOrderAction, setRepairStatusAction } from "./actions";

export function CreateRepairOrderForm({ vehicles }: { vehicles: { id: string; label: string }[] }) {
  const { submit, pending } = useToastAction(createRepairOrderAction);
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
      <div className="grid gap-1"><Label htmlFor="ro-desc">Descripción</Label><Input id="ro-desc" name="description" /></div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Abrir orden</Button></div>
    </form>
  );
}

export function AssignMechanicForm({ orderId, mechanics }: { orderId: string; mechanics: { id: string; full_name: string | null }[] }) {
  const { submit, pending } = useToastAction(assignMechanicAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <Select name="mechanic_id" required>
        <SelectTrigger className="h-8 w-36"><SelectValue placeholder="Mecánico" /></SelectTrigger>
        <SelectContent>
          {mechanics.map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Sin nombre"}</SelectItem>)}
        </SelectContent>
      </Select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>+</Button>
    </form>
  );
}

export function RepairItemsForm({ orderId }: { orderId: string }) {
  const { submit, pending } = useToastAction(addRepairItemAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <Input name="description" placeholder="Partida" className="h-8 w-40" />
      <Input name="cost" type="number" min={0} step="0.01" placeholder="Costo" className="h-8 w-24" />
      <Select name="currency" defaultValue="DOP">
        <SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
      </Select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>+</Button>
    </form>
  );
}

export function RepairActions({ orderId, status }: { orderId: string; status: string }) {
  return (
    <form action={setRepairStatusAction} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <StatusSelect name="status" value={status} />
      <Button type="submit" size="sm" variant="outline">Aplicar</Button>
    </form>
  );
}

function StatusSelect({ name, value }: { name: string; value: string }) {
  return (
    <Select name={name} defaultValue={value}>
      <SelectTrigger className="h-8 w-32"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="received">Recibida</SelectItem>
        <SelectItem value="in_progress">En curso</SelectItem>
        <SelectItem value="ready">Lista</SelectItem>
        <SelectItem value="delivered">Entregada</SelectItem>
        <SelectItem value="cancelled">Cancelada</SelectItem>
      </SelectContent>
    </Select>
  );
}
