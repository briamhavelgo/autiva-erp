"use client";

import { Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Button } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { addRepairItemAction, assignMechanicAction, setRepairStatusAction } from "./actions";

export function AssignMechanicForm({ orderId, mechanics }: { orderId: string; mechanics: { id: string; full_name: string | null }[] }) {
  const { submit, pending } = useToastAction(assignMechanicAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <Select name="mechanic_id" required>
        <SelectTrigger className="h-8 w-36"><SelectValue placeholder="Mecánico" /></SelectTrigger>
        <SelectContent>
          {mechanics.length ? mechanics.map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Sin nombre"}</SelectItem>) : <SelectEmpty>No hay mecánicos disponibles para asignar.</SelectEmpty>}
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
  const { submit, pending } = useToastAction(setRepairStatusAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <StatusSelect name="status" value={status} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Aplicar</Button>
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
