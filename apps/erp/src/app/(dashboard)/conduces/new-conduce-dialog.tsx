"use client";

import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { createExitAction } from "@/app/(dashboard)/inventory/actions";
import { FormDialog } from "@/components/form-dialog";
import { ExitMovementFields } from "@/components/vehicle-exit-dialogs";
import { FUEL_LEVELS, FUEL_LEVEL_LABELS, VEHICLE_EXIT_REASONS, vehicleExitReasonLabel } from "@/lib/vehicle-exits";

export function NewConduceDialog({ vehicleOptions }: { vehicleOptions: { id: string; label: string }[] }) {
  return (
    <FormDialog
      title="Nuevo conduce de salida"
      description="Registra la salida de un vehículo. El número se asigna al guardar."
      action={createExitAction}
      submitLabel="Registrar salida"
      contentClassName="sm:max-w-2xl"
      trigger={<Button type="button" size="sm"><Plus className="mr-1 h-4 w-4" aria-hidden="true" />Nuevo conduce</Button>}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2 md:col-span-2">
          <Label>Vehículo *</Label>
          <Select name="vehicle_id" required>
            <SelectTrigger><SelectValue placeholder={vehicleOptions.length ? "Elige un vehículo" : "No hay vehículos disponibles para salir"} /></SelectTrigger>
            <SelectContent>
              {vehicleOptions.map((vehicle) => (
                <SelectItem key={vehicle.id} value={vehicle.id}>{vehicle.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label>Motivo</Label>
          <Select name="reason" defaultValue="test_drive">
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {VEHICLE_EXIT_REASONS.map((reason) => (
                <SelectItem key={reason} value={reason}>{vehicleExitReasonLabel(reason)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="nc-customer">Cliente</Label>
          <Input id="nc-customer" name="customer_name" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="nc-phone">Teléfono cliente</Label>
          <Input id="nc-phone" name="customer_phone" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="nc-driver">Chofer</Label>
          <Input id="nc-driver" name="driver_name" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="nc-license">Licencia del chofer</Label>
          <Input id="nc-license" name="driver_license" maxLength={60} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="nc-km">Kilometraje de salida</Label>
          <Input id="nc-km" name="odometer_out" type="number" min={0} max={10000000} step={1} inputMode="numeric" />
        </div>
        <div className="grid gap-2">
          <Label>Combustible de salida</Label>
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
          <Label htmlFor="nc-expected">Regreso esperado</Label>
          <Input id="nc-expected" name="expected_return_at" type="datetime-local" />
        </div>
        <ExitMovementFields idPrefix="nc" />
        <div className="grid gap-2 md:col-span-2">
          <Label htmlFor="nc-notes">Notas</Label>
          <Input id="nc-notes" name="notes" />
        </div>
      </div>
    </FormDialog>
  );
}
