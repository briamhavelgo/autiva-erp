"use client";

import Link from "next/link";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { addVehicleCostAction, createExitAction, deleteVehicleAction, returnExitAction, updateVehicleStatusAction } from "../actions";
import { useToastAction } from "@/lib/use-toast-action";
import { fmtDateTime, VEHICLE_STATUS_LABELS } from "@/lib/format";
import { vehicleExitReasonLabel } from "@/lib/vehicle-exits";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { HelpLabel } from "@/components/help-label";

export function VehicleActions({ vehicle }: { vehicle: { id: string; status: string } }) {
  const status = useToastAction(updateVehicleStatusAction);
  const cost = useToastAction(addVehicleCostAction);
  const exit = useToastAction(createExitAction);
  const remove = useToastAction(deleteVehicleAction);

  return (
    <div className="space-y-8">
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm"><Link href={`/inventory/${vehicle.id}/edit`}>Editar vehículo</Link></Button>
        <ConfirmDialog
          title="Eliminar vehículo"
          description="Solo se puede eliminar un vehículo sin operaciones ni movimientos asociados. Esta acción no se puede deshacer."
          confirmLabel="Eliminar"
          destructive
          action={remove.submit}
          hiddenInputs={[{ name: "vehicle_id", value: vehicle.id }]}
          trigger={<Button type="button" variant="destructive" size="sm">Eliminar</Button>}
        />
      </div>
      <section className="rounded-lg border p-4">
        <h3 className="mb-3 text-sm font-semibold">Cambiar estado</h3>
        <form action={status.submit} className="flex items-end gap-3">
          <input type="hidden" name="vehicle_id" value={vehicle.id} />
          <div className="grid gap-2">
             <HelpLabel help="Estado operativo al que quieres mover el vehículo dentro del inventario.">Estado</HelpLabel>
            <Select name="status" defaultValue={vehicle.status}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(VEHICLE_STATUS_LABELS).map(([k, v]) => (
                  <SelectItem key={k} value={k}>{v}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="sm" disabled={status.pending}>Aplicar</Button>
        </form>
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="mb-3 text-sm font-semibold">Registrar costo directo</h3>
        <form action={cost.submit} className="grid gap-3 md:grid-cols-4">
          <input type="hidden" name="vehicle_id" value={vehicle.id} />
          <div className="grid min-w-0 gap-2">
             <HelpLabel htmlFor="cost-type" help="Categoría del costo directo que se agregará al vehículo, como flete, aduana, seguro, reparación o transporte.">Tipo</HelpLabel>
            <Select name="type" defaultValue="Flete Marítimo">
              <SelectTrigger className="w-full min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="Flete Marítimo">Flete Marítimo / Exterior</SelectItem>
                <SelectItem value="Gastos Aduanales">Gastos Aduanales / DGA</SelectItem>
                <SelectItem value="Seguro de Carga">Seguro de Carga</SelectItem>
                <SelectItem value="Grúa / Transporte">Grúa / Transporte Local</SelectItem>
                <SelectItem value="Comisión de Subasta">Comisión de Subasta</SelectItem>
                <SelectItem value="Reparación / Piezas">Reparación / Piezas</SelectItem>
                <SelectItem value="Detailing / Limpieza">Detailing / Limpieza</SelectItem>
                <SelectItem value="Gestoría / Traspaso">Gestoría / Traspaso</SelectItem>
                <SelectItem value="Otro">Otro gasto directo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="cost-amount" help="Valor del costo directo en la moneda seleccionada.">Monto</HelpLabel>
            <Input id="cost-amount" name="amount" type="number" min={0} step="0.01" required />
          </div>
          <div className="grid gap-2">
             <HelpLabel help="Moneda en la que se registró el costo directo.">Moneda</HelpLabel>
            <Select name="currency" defaultValue="DOP">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="cost-date" help="Fecha en la que se incurrió en el costo.">Fecha</HelpLabel>
            <Input id="cost-date" name="date" type="date" />
          </div>
          <div className="md:col-span-4 grid gap-2">
             <HelpLabel htmlFor="cost-note" help="Detalle opcional que ayuda a identificar o justificar el costo.">Nota</HelpLabel>
            <Input id="cost-note" name="note" />
          </div>
          <div>
            <Button type="submit" size="sm" disabled={cost.pending}>Registrar costo</Button>
          </div>
        </form>
      </section>

      <section className="rounded-lg border p-4">
        <h3 className="mb-3 text-sm font-semibold">Conduce de salida</h3>
        <form action={exit.submit} className="grid gap-3 md:grid-cols-3">
          <input type="hidden" name="vehicle_id" value={vehicle.id} />
          <div className="grid gap-2">
             <HelpLabel help="Razón por la que el vehículo sale temporalmente del inventario, como prueba de manejo o entrega.">Motivo</HelpLabel>
            <Select name="reason" defaultValue="test_drive">
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="test_drive">Prueba de manejo</SelectItem>
                <SelectItem value="delivery">Entrega</SelectItem>
                <SelectItem value="external">Externo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-customer" help="Cliente que utiliza o recibe el vehículo durante la salida.">Cliente</HelpLabel>
            <Input id="exit-customer" name="customer_name" />
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-driver" help="Persona que conducirá el vehículo durante la salida.">Chofer</HelpLabel>
            <Input id="exit-driver" name="driver_name" />
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-phone" help="Teléfono del cliente asociado a la salida.">Teléfono cliente</HelpLabel>
            <Input id="exit-phone" name="customer_phone" />
          </div>
          <div className="grid gap-2 md:col-span-2">
             <HelpLabel htmlFor="exit-notes" help="Información adicional sobre la salida, destino o condiciones de devolución.">Notas</HelpLabel>
            <Input id="exit-notes" name="notes" />
          </div>
          <div>
            <Button type="submit" size="sm" disabled={exit.pending}>Registrar salida</Button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function ExitsTable({ exits, vehicleId }: { exits: { id: string; reason: string; customer_name: string | null; out_at: string; returned_at: string | null }[]; vehicleId: string }) {
  const ret = useToastAction(returnExitAction);

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Motivo</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Salida</TableHead>
          <TableHead>Retorno</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {exits.map((e) => (
          <TableRow key={e.id}>
            <TableCell>{vehicleExitReasonLabel(e.reason)}</TableCell>
            <TableCell>{e.customer_name ?? "-"}</TableCell>
            <TableCell>{fmtDateTime(e.out_at)}</TableCell>
            <TableCell>{e.returned_at ? fmtDateTime(e.returned_at) : <span className="text-amber-600">Pendiente</span>}</TableCell>
            <TableCell>
              {!e.returned_at ? (
                <form action={ret.submit}>
                  <input type="hidden" name="exit_id" value={e.id} />
                  <input type="hidden" name="vehicle_id" value={vehicleId} />
                  <Button type="submit" size="sm" variant="outline" disabled={ret.pending}>Marcar devuelto</Button>
                </form>
              ) : null}
            </TableCell>
          </TableRow>
        ))}
        {!exits.length ? (
          <TableRow><TableCell colSpan={5} className="text-muted-foreground">Sin conduces</TableCell></TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}
