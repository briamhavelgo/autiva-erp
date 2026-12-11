"use client";

import Link from "next/link";
import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { addVehicleCostAction, createExitAction, deleteVehicleAction, returnExitAction, updateVehicleStatusAction, voidExitAction } from "../actions";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { fmtDateTime, VEHICLE_STATUS_LABELS } from "@/lib/format";
import { FUEL_LEVELS, FUEL_LEVEL_LABELS, VEHICLE_EXIT_STATE_LABELS, fuelLevelLabel, vehicleExitReasonLabel, type VehicleExitState } from "@/lib/vehicle-exits";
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
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-license" help="Número de licencia de conducir de quien se lleva el vehículo (opcional).">Licencia del chofer</HelpLabel>
            <Input id="exit-license" name="driver_license" maxLength={60} />
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-odometer" help="Kilometraje que marca el vehículo al salir. Sirve para comprobar el recorrido al regresar.">Kilometraje de salida</HelpLabel>
            <Input id="exit-odometer" name="odometer_out" type="number" min={0} max={10000000} step={1} inputMode="numeric" />
          </div>
          <div className="grid gap-2">
             <HelpLabel help="Nivel de combustible al salir.">Combustible de salida</HelpLabel>
            <Select name="fuel_out">
              <SelectTrigger><SelectValue placeholder="Sin indicar" /></SelectTrigger>
              <SelectContent>
                {FUEL_LEVELS.map((level) => (
                  <SelectItem key={level} value={level}>{FUEL_LEVEL_LABELS[level]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
             <HelpLabel htmlFor="exit-expected" help="Hora en que debe regresar el vehículo. Pasada esa hora el conduce se marca como atrasado.">Regreso esperado</HelpLabel>
            <Input id="exit-expected" name="expected_return_at" type="datetime-local" />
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

export interface ExitRow {
  id: string;
  conduce_no: string;
  reason: string;
  customer_name: string | null;
  out_at: string;
  returned_at: string | null;
  expected_return_at: string | null;
  odometer_out: number | null;
  odometer_in: number | null;
  fuel_out: string | null;
  fuel_in: string | null;
  void_reason: string | null;
  state: VehicleExitState;
}

const STATE_BADGE: Record<VehicleExitState, "warning" | "destructive" | "success" | "outline"> = {
  open: "warning",
  overdue: "destructive",
  returned: "success",
  voided: "outline"
};

export function ExitsTable({ exits, vehicleId, canVoid }: { exits: ExitRow[]; vehicleId: string; canVoid: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>No.</TableHead>
          <TableHead>Motivo</TableHead>
          <TableHead>Cliente</TableHead>
          <TableHead>Salida</TableHead>
          <TableHead>Retorno</TableHead>
          <TableHead>Km</TableHead>
          <TableHead>Combustible</TableHead>
          <TableHead>Estado</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {exits.map((e) => (
          <TableRow key={e.id} className={e.state === "voided" ? "text-muted-foreground" : undefined}>
            <TableCell className="whitespace-nowrap font-medium">{e.conduce_no}</TableCell>
            <TableCell>{vehicleExitReasonLabel(e.reason)}</TableCell>
            <TableCell>{e.customer_name ?? "-"}</TableCell>
            <TableCell>{fmtDateTime(e.out_at)}</TableCell>
            <TableCell>
              {e.returned_at
                ? fmtDateTime(e.returned_at)
                : e.expected_return_at && e.state !== "voided"
                  ? <span className="text-xs text-muted-foreground">Esperado {fmtDateTime(e.expected_return_at)}</span>
                  : "-"}
            </TableCell>
            <TableCell className="whitespace-nowrap">{formatKm(e.odometer_out, e.odometer_in)}</TableCell>
            <TableCell className="whitespace-nowrap">{formatFuel(e.fuel_out, e.fuel_in)}</TableCell>
            <TableCell>
              <Badge variant={STATE_BADGE[e.state]} title={e.void_reason ?? undefined}>{VEHICLE_EXIT_STATE_LABELS[e.state]}</Badge>
            </TableCell>
            <TableCell>
              <div className="flex gap-2">
                {e.state === "open" || e.state === "overdue" ? <ReturnExitDialog exit={e} vehicleId={vehicleId} /> : null}
                {canVoid && e.state !== "voided" ? <VoidExitDialog exit={e} vehicleId={vehicleId} /> : null}
              </div>
            </TableCell>
          </TableRow>
        ))}
        {!exits.length ? (
          <TableRow><TableCell colSpan={9} className="text-muted-foreground">Sin conduces</TableCell></TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}

function formatKm(out: number | null, back: number | null): string {
  if (out == null && back == null) return "-";
  const fmt = (v: number | null) => (v == null ? "?" : v.toLocaleString("en-US"));
  return `${fmt(out)} → ${fmt(back)}`;
}

function formatFuel(out: string | null, back: string | null): string {
  if (!out && !back) return "-";
  return `${fuelLevelLabel(out)} → ${fuelLevelLabel(back)}`;
}

function ReturnExitDialog({ exit, vehicleId }: { exit: ExitRow; vehicleId: string }) {
  return (
    <FormDialog
      title={`Devolución del conduce ${exit.conduce_no}`}
      description="Anota cómo regresa el vehículo. El kilometraje no puede ser menor que el de salida."
      action={returnExitAction}
      submitLabel="Marcar devuelto"
      hiddenInputs={[{ name: "exit_id", value: exit.id }, { name: "vehicle_id", value: vehicleId }]}
      trigger={<Button type="button" size="sm" variant="outline">Marcar devuelto</Button>}
    >
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor={`return-km-${exit.id}`}>Kilometraje de regreso{exit.odometer_out != null ? ` (salió con ${exit.odometer_out.toLocaleString("en-US")})` : ""}</Label>
          <Input id={`return-km-${exit.id}`} name="odometer_in" type="number" min={exit.odometer_out ?? 0} max={10000000} step={1} inputMode="numeric" />
        </div>
        <div className="grid gap-2">
          <Label>Combustible de regreso</Label>
          <Select name="fuel_in">
            <SelectTrigger><SelectValue placeholder="Sin indicar" /></SelectTrigger>
            <SelectContent>
              {FUEL_LEVELS.map((level) => (
                <SelectItem key={level} value={level}>{FUEL_LEVEL_LABELS[level]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`return-notes-${exit.id}`}>Notas</Label>
          <Input id={`return-notes-${exit.id}`} name="return_notes" maxLength={1000} />
        </div>
      </div>
    </FormDialog>
  );
}

function VoidExitDialog({ exit, vehicleId }: { exit: ExitRow; vehicleId: string }) {
  return (
    <FormDialog
      title={`Anular el conduce ${exit.conduce_no}`}
      description="El conduce se conserva en el historial como anulado y deja de contar como salida abierta."
      action={voidExitAction}
      submitLabel="Anular conduce"
      hiddenInputs={[{ name: "exit_id", value: exit.id }, { name: "vehicle_id", value: vehicleId }]}
      trigger={<Button type="button" size="sm" variant="ghost">Anular</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`void-reason-${exit.id}`}>Motivo *</Label>
        <Input id={`void-reason-${exit.id}`} name="reason" minLength={5} maxLength={500} required />
      </div>
    </FormDialog>
  );
}
