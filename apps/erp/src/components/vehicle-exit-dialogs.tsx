"use client";

import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { returnExitAction, voidExitAction } from "@/app/(dashboard)/inventory/actions";
import { FormDialog } from "@/components/form-dialog";
import { FUEL_LEVELS, FUEL_LEVEL_LABELS, VEHICLE_EXIT_STATE_LABELS, fuelLevelLabel, type VehicleExitState } from "@/lib/vehicle-exits";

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
  sale_order_id?: string | null;
  state: VehicleExitState;
}

export const STATE_BADGE: Record<VehicleExitState, "warning" | "destructive" | "success" | "outline"> = {
  open: "warning",
  overdue: "destructive",
  returned: "success",
  delivered: "success",
  voided: "outline"
};

export function formatKm(out: number | null, back: number | null): string {
  if (out == null && back == null) return "-";
  const fmt = (v: number | null) => (v == null ? "?" : v.toLocaleString("en-US"));
  return `${fmt(out)} → ${fmt(back)}`;
}

export function formatFuel(out: string | null, back: string | null): string {
  if (!out && !back) return "-";
  return `${fuelLevelLabel(out)} → ${fuelLevelLabel(back)}`;
}

export function ReturnExitDialog({ exit, vehicleId }: { exit: ExitRow; vehicleId: string }) {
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

export function VoidExitDialog({ exit, vehicleId }: { exit: ExitRow; vehicleId: string }) {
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

export function ExitStateBadge({ state, voidReason }: { state: VehicleExitState; voidReason?: string | null }) {
  return <Badge variant={STATE_BADGE[state]} title={voidReason ?? undefined}>{VEHICLE_EXIT_STATE_LABELS[state]}</Badge>;
}
