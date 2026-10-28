"use client";

import { Button, HelpTooltip, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { addRepairItemAction, assignMechanicAction, setRepairStatusAction } from "./actions";

export function AssignMechanicForm({ orderId, mechanics }: { orderId: string; mechanics: { id: string; full_name: string | null }[] }) {
  const { submit, pending } = useToastAction(assignMechanicAction);
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <HelpTooltip text="Mecánico responsable de ejecutar el trabajo de esta orden." />
      <Select name="mechanic_id" required>
        <SelectTrigger className="h-8 w-36" aria-label="Mecánico asignado"><SelectValue placeholder="Mecánico" /></SelectTrigger>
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
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <HelpTooltip text="Descripción de la pieza, servicio o mano de obra que se agrega a la orden." />
      <Input name="description" aria-label="Descripción de la partida" placeholder="Partida" className="h-8 w-40" />
      <HelpTooltip text="Costo unitario de la partida en la moneda seleccionada." />
      <Input name="cost" aria-label="Costo unitario" type="number" min={0} step="0.01" placeholder="Costo" className="h-8 w-24" />
      <HelpTooltip text="Cantidad de piezas o unidades de la partida." />
      <Input name="qty" aria-label="Cantidad" type="number" min={1} step="1" defaultValue={1} placeholder="Cant." className="h-8 w-16" />
      <Select name="item_type" defaultValue="part">
        <SelectTrigger className="h-8 w-28" aria-label="Tipo de partida"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="labor">Mano de obra</SelectItem>
          <SelectItem value="part">Repuesto</SelectItem>
          <SelectItem value="general">General</SelectItem>
        </SelectContent>
      </Select>
      <HelpTooltip text="Moneda en la que está expresado el costo de la partida." />
      <Select name="currency" defaultValue="DOP">
        <SelectTrigger className="h-8 w-20" aria-label="Moneda de la partida"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
      </Select>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>+</Button>
    </form>
  );
}

export function RepairActions({ orderId, status }: { orderId: string; status: string }) {
  const { submit, pending } = useToastAction(setRepairStatusAction);
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
      <HelpTooltip text="Estado actual de la orden de reparación. Cambiarlo comunica el avance del trabajo." />
      <StatusSelect name="status" value={status} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Aplicar</Button>
    </form>
  );
}

function StatusSelect({ name, value }: { name: string; value: string }) {
  return (
    <Select name={name} defaultValue={value}>
      <SelectTrigger className="h-8 w-32" aria-label="Nuevo estado de la orden"><SelectValue /></SelectTrigger>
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
