"use client";

import { useState, type ReactNode } from "react";
import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { returnExitAction, voidExitAction } from "@/app/(dashboard)/inventory/actions";
import { FormDialog } from "@/components/form-dialog";
import { isoToDealerLocal } from "@/lib/sale-delivery";
import type { ActionResult } from "@/lib/use-toast-action";
import { EXIT_TEXT_LIMITS, FUEL_LEVELS, FUEL_LEVEL_LABELS, VEHICLE_EXIT_REASONS, VEHICLE_EXIT_STATE_LABELS, fuelLevelLabel, vehicleExitReasonLabel, type VehicleExitState } from "@/lib/vehicle-exits";
import { reasonUsesWorkshop, workshopKindLabel } from "@/lib/workshops";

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
  from_location?: string | null;
  to_location?: string | null;
  handed_over_by?: string | null;
  received_by?: string | null;
  return_received_by?: string | null;
  state: VehicleExitState;
}

export interface WorkshopOption {
  id: string;
  name: string;
  kind: string;
}

/**
 * Motivo del conduce y, cuando el motivo es taller o pintura, el taller del catálogo al que va el vehículo.
 * El taller es opcional: si no se elige, el destino sigue siendo texto libre. Al elegirlo, el servidor usa su
 * nombre como destino cuando el campo «Destino» queda vacío.
 */
export function ExitReasonFields({ idPrefix, workshops, helpLabel }: { idPrefix: string; workshops: WorkshopOption[]; helpLabel?: (text: string) => ReactNode }) {
  const [reason, setReason] = useState<string>("test_drive");
  const showWorkshop = reasonUsesWorkshop(reason);
  const label = (text: string) => (helpLabel ? helpLabel(text) : <Label>{text}</Label>);
  return (
    <>
      <div className="grid gap-2">
        {label("Motivo")}
        <Select name="reason" value={reason} onValueChange={setReason}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {VEHICLE_EXIT_REASONS.map((value) => (
              <SelectItem key={value} value={value}>{vehicleExitReasonLabel(value)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {showWorkshop ? (
        <div className="grid gap-2">
          <Label htmlFor={`${idPrefix}-workshop`}>Taller</Label>
          <Select name="workshop_id" defaultValue="none">
            <SelectTrigger id={`${idPrefix}-workshop`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="none">Sin taller del catálogo</SelectItem>
              {workshops.map((workshop) => (
                <SelectItem key={workshop.id} value={workshop.id}>{workshop.name} · {workshopKindLabel(workshop.kind)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {workshops.length === 0 ? <p className="text-xs text-muted-foreground">Aún no hay talleres activos. Créalos en Taller → Talleres.</p> : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * Campos del movimiento de un vehículo: de dónde sale, a dónde va, quién entrega, quién recibe y en qué condición.
 * Todo es texto libre; solo el destino es obligatorio cuando el motivo es taller, pintura o traslado interno
 * (lo valida el servidor). Se usa en el formulario de la lista de conduces y en el de la ficha del vehículo.
 */
export function ExitMovementFields({ idPrefix }: { idPrefix: string }) {
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-out-at`}>Fecha y hora de salida</Label>
        <Input id={`${idPrefix}-out-at`} name="out_at" type="datetime-local" />
        <p className="text-xs text-muted-foreground">Déjala vacía para usar la hora actual. Indícala para registrar una salida que ya ocurrió.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-from`}>Ubicación de salida</Label>
        <Input id={`${idPrefix}-from`} name="from_location" maxLength={EXIT_TEXT_LIMITS.location} placeholder="Ej. Patio principal" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-to`}>Destino</Label>
        <Input id={`${idPrefix}-to`} name="to_location" maxLength={EXIT_TEXT_LIMITS.location} placeholder="Ej. Taller, pintura, otra sucursal" />
        <p className="text-xs text-muted-foreground">Obligatorio en taller, pintura y traslado interno.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-handed`}>Entrega</Label>
        <Input id={`${idPrefix}-handed`} name="handed_over_by" maxLength={EXIT_TEXT_LIMITS.person} placeholder="Quién entrega el vehículo" />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${idPrefix}-received`}>Recibe</Label>
        <Input id={`${idPrefix}-received`} name="received_by" maxLength={EXIT_TEXT_LIMITS.person} placeholder="Quién lo recibe en el destino" />
      </div>
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor={`${idPrefix}-condition`}>Condición al salir</Label>
        <Textarea id={`${idPrefix}-condition`} name="condition_out" rows={2} maxLength={EXIT_TEXT_LIMITS.condition} placeholder="Golpes, rayones, faltantes u otras observaciones" />
      </div>
    </>
  );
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

export function ReturnExitDialog({ exit, vehicleId, action = returnExitAction }: { exit: Pick<ExitRow, "id" | "conduce_no" | "out_at" | "odometer_out"> & Partial<ExitRow>; vehicleId: string; action?: (prev: ActionResult, fd: FormData) => Promise<ActionResult> }) {
  return (
    <FormDialog
      title={`Devolución del conduce ${exit.conduce_no}`}
      description="Anota cómo regresa el vehículo. El kilometraje no puede ser menor que el de salida."
      action={action}
      submitLabel="Marcar devuelto"
      hiddenInputs={[{ name: "exit_id", value: exit.id }, { name: "vehicle_id", value: vehicleId }]}
      trigger={<Button type="button" size="sm" variant="outline">Marcar devuelto</Button>}
    >
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor={`return-at-${exit.id}`}>Fecha y hora de regreso</Label>
          <Input id={`return-at-${exit.id}`} name="returned_at" type="datetime-local" min={isoToDealerLocal(exit.out_at)} />
          <p className="text-xs text-muted-foreground">Déjala vacía para usar la hora actual. Indícala para registrar un regreso que ya ocurrió.</p>
        </div>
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
          <Label htmlFor={`return-received-${exit.id}`}>Quién lo recibió</Label>
          <Input id={`return-received-${exit.id}`} name="return_received_by" maxLength={EXIT_TEXT_LIMITS.person} placeholder="Persona que recibe el vehículo al regresar" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`return-condition-${exit.id}`}>Condición al regresar</Label>
          <Textarea id={`return-condition-${exit.id}`} name="return_condition" rows={2} maxLength={EXIT_TEXT_LIMITS.condition} placeholder="Estado en que regresa: golpes, rayones, faltantes" />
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
