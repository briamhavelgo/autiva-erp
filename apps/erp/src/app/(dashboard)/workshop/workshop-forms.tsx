"use client";

import { Button, HelpTooltip, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { addRepairItemAction, assignMechanicAction, setRepairStatusAction } from "./actions";

export function AssignMechanicForm({ orderId, mechanics }: { orderId: string; mechanics: { id: string; full_name: string | null }[] }) {
  const { submit, pending } = useToastAction(assignMechanicAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
       <div className="flex items-center gap-1">
         <HelpTooltip text="Mecánico responsable de ejecutar el trabajo de esta orden." />
         <Select name="mechanic_id" required>
           <SelectTrigger className="h-8 w-36"><SelectValue placeholder="Mecánico" /></SelectTrigger>
           <SelectContent>
             {mechanics.length ? mechanics.map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name ?? "Sin nombre"}</SelectItem>) : <SelectEmpty>No hay mecánicos disponibles para asignar.</SelectEmpty>}
           </SelectContent>
         </Select>
       </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>+</Button>
    </form>
  );
}

export function RepairItemsForm({ orderId }: { orderId: string }) {
  const { submit, pending } = useToastAction(addRepairItemAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
       <div className="flex items-center gap-1">
         <HelpTooltip text="Descripción de la pieza, servicio o mano de obra que se agrega a la orden." />
         <Input name="description" placeholder="Partida" className="h-8 w-40" />
       </div>
       <div className="flex items-center gap-1">
         <HelpTooltip text="Costo de la partida en la moneda seleccionada." />
         <Input name="cost" type="number" min={0} step="0.01" placeholder="Costo" className="h-8 w-24" />
       </div>
       <div className="flex items-center gap-1">
         <HelpTooltip text="Moneda en la que está expresado el costo de la partida." />
         <Select name="currency" defaultValue="DOP">
           <SelectTrigger className="h-8 w-20"><SelectValue /></SelectTrigger>
           <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
         </Select>
       </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>+</Button>
    </form>
  );
}

export function RepairActions({ orderId, status }: { orderId: string; status: string }) {
  const { submit, pending } = useToastAction(setRepairStatusAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="order_id" value={orderId} />
       <div className="flex items-center gap-1">
         <HelpTooltip text="Estado actual de la orden de reparación. Cambiarlo comunica el avance del trabajo." />
         <StatusSelect name="status" value={status} />
       </div>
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
