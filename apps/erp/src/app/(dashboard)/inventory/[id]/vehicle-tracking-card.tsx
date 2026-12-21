"use client";

import { useEffect, useMemo, useState, useTransition, type FormEvent } from "react";
import type { VehicleTrackingStage } from "@autiva/database";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea
} from "@autiva/ui/components";
import { CheckCircle2, Circle, Plus } from "lucide-react";
import { recordVehicleTrackingStageAction } from "../actions";
import { useToastAction } from "@/lib/use-toast-action";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { HelpLabel } from "@/components/help-label";
import { RoleGate } from "@/components/role-gate";
import { nextTrackingStage, stagesForSource, VEHICLE_TRACKING_LABELS } from "@/lib/vehicle-tracking";
import { CO2_OPTIONS, getCo2OptionValue } from "@/lib/dgii-tax";
import { submitFormInTransition } from "@/lib/form-submit";

export interface TrackingEvent {
  stage: VehicleTrackingStage;
  occurred_at: string;
  reference: string | null;
  notes: string | null;
  cost: { amount: number; currency: string; type: string } | null;
}

export function VehicleTrackingCard({
  vehicleId,
  role,
  source,
  events,
  branches,
  defaults
}: {
  vehicleId: string;
  role: string;
  source: string;
  events: TrackingEvent[];
  branches: { id: string; name: string; is_main: boolean }[];
  defaults: {
    cifUsd: number | null;
    rate: number | null;
    co2: number | null;
    listPrice: number | null;
    listCurrency: string;
    branchId: string | null;
    location: string | null;
  };
}) {
  const { state, submit, pending } = useToastAction(recordVehicleTrackingStageAction);
  const [, startTransition] = useTransition();
  // Se envía con onSubmit y no con <form action>: React 19 reinicia el form al completar la acción
  // y el stage volvía a "Embarque / tránsito", perdiendo los campos de Aduana/CIF si el servidor rechazaba el envío.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter instanceof HTMLElement ? submitter : null);
    submitFormInTransition(event, formData, submit, startTransition);
  };
  const [open, setOpen] = useState(false);
  const done = useMemo(() => new Map(events.map((e) => [e.stage, e])), [events]);
  const stages = useMemo(() => stagesForSource(source), [source]);
  const next = nextTrackingStage([...done.keys()], source);
  const doneCount = stages.filter((stage) => done.has(stage)).length;
  const [stage, setStage] = useState<VehicleTrackingStage>(next ?? "ready_for_sale");
  // Fecha local del usuario, no UTC, para no adelantar el día por la noche.
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

  useEffect(() => {
    if (state.success) setOpen(false);
  }, [state.success]);

  return (
    <div className="rounded-xl border bg-card/50 p-5 shadow-sm">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div>
          <h3 className="text-base font-semibold text-foreground">Trazabilidad</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {doneCount} de {stages.length} etapas registradas
          </p>
        </div>
        <RoleGate role={role} module="inventory">
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" onClick={() => setStage(next ?? "ready_for_sale")}>
                <Plus className="mr-1 h-4 w-4" />
                Registrar etapa
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Registrar etapa</DialogTitle>
                <DialogDescription>
                  Cada etapa guarda su fecha, referencia, notas y un costo opcional. Registrar una etapa existente la corrige.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4">
                <input type="hidden" name="vehicle_id" value={vehicleId} />
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <HelpLabel help="Etapa del ciclo que quieres registrar o corregir.">Etapa</HelpLabel>
                    <Select name="stage" value={stage} onValueChange={(value) => setStage(value as VehicleTrackingStage)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {stages.map((value) => (
                          <SelectItem key={value} value={value}>{VEHICLE_TRACKING_LABELS[value]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <HelpLabel htmlFor="tracking-date" help="Fecha en que ocurrió la etapa.">Fecha</HelpLabel>
                    <Input id="tracking-date" name="occurred_at" type="date" defaultValue={today} required />
                  </div>
                </div>

                {stage === "customs" ? (
                  <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                    <div className="grid min-w-0 gap-2">
                      <HelpLabel htmlFor="tracking-cif" help="Valor aduanal CIF en USD. Al guardarlo se calculan placa y CO2.">CIF (USD)</HelpLabel>
                      <Input id="tracking-cif" name="cif_usd" type="number" min={0} step="0.01" defaultValue={defaults.cifUsd ?? ""} required />
                    </div>
                    <div className="grid min-w-0 gap-2">
                      <HelpLabel htmlFor="tracking-rate" help="Tasa del Banco Central para la fecha del CIF (día hábil anterior).">Tasa BC</HelpLabel>
                      <Input id="tracking-rate" name="cif_exchange_rate" type="number" min={0.01} step="0.0001" defaultValue={defaults.rate ?? ""} required />
                    </div>
                    <div className="grid min-w-0 gap-2 sm:col-span-2">
                      <HelpLabel htmlFor="tracking-co2" help="Rango de emisiones del vehículo en gramos de CO2 por kilómetro. Selecciona el valor según la marca, modelo y motor; determina el porcentaje del impuesto por emisiones.">Emisiones de CO2 *</HelpLabel>
                      <Select
                        name="co2_g_km"
                        defaultValue={defaults.co2 != null ? getCo2OptionValue(defaults.co2) : undefined}
                      >
                        <SelectTrigger id="tracking-co2" className="min-w-0"><SelectValue placeholder="Selecciona escala de emisiones CO2" /></SelectTrigger>
                        <SelectContent>
                          {CO2_OPTIONS.map((opt) => (
                            <SelectItem key={opt.value} value={opt.value}>
                              {opt.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : null}

                {stage === "arrival" ? (
                  <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <HelpLabel help="Sucursal donde queda el vehículo al llegar.">Sucursal</HelpLabel>
                      <Select name="branch_id" defaultValue={defaults.branchId ?? branches.find((b) => b.is_main)?.id ?? branches[0]?.id}>
                        <SelectTrigger><SelectValue placeholder="Sucursal" /></SelectTrigger>
                        <SelectContent>
                          {branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="tracking-location" help="Ubicación física dentro del dealer.">Ubicación</HelpLabel>
                      <Input id="tracking-location" name="location" defaultValue={defaults.location ?? ""} placeholder="Patio principal" />
                    </div>
                  </div>
                ) : null}

                {stage === "ready_for_sale" ? (
                  <div className="grid gap-4 rounded-lg border bg-muted/30 p-3 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="tracking-list-price" help="Precio de venta al público, con ITBIS incluido.">Precio de lista</HelpLabel>
                      <Input id="tracking-list-price" name="list_price" type="number" min={0} step="0.01" defaultValue={defaults.listPrice ?? ""} />
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel help="Moneda del precio de lista.">Moneda</HelpLabel>
                      <Select name="list_currency" defaultValue={defaults.listCurrency}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                ) : null}

                <div className="grid gap-2">
                  <HelpLabel htmlFor="tracking-reference" help="Nº de BL, booking, declaración o documento de la etapa.">Referencia</HelpLabel>
                  <Input id="tracking-reference" name="reference" placeholder="BL-001, DUA, etc." />
                </div>
                <div className="grid gap-2">
                  <HelpLabel htmlFor="tracking-notes" help="Detalle opcional de la etapa.">Notas</HelpLabel>
                  <Textarea id="tracking-notes" name="notes" placeholder="Observaciones de la etapa" />
                </div>

                <div className="grid gap-3 rounded-lg border bg-muted/30 p-3 sm:grid-cols-3">
                  <div className="grid gap-2">
                    <HelpLabel htmlFor="tracking-cost" help="Costo directo opcional asociado a esta etapa (flete, aduana, transporte, acondicionamiento).">Costo</HelpLabel>
                    <Input id="tracking-cost" name="cost_amount" type="number" min={0} step="0.01" placeholder="0.00" />
                  </div>
                  <div className="grid gap-2">
                    <HelpLabel help="Moneda del costo.">Moneda</HelpLabel>
                    <Select name="cost_currency" defaultValue="DOP">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="DOP">DOP</SelectItem>
                        <SelectItem value="USD">USD</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <HelpLabel htmlFor="tracking-cost-concept" help="Concepto del costo; si se deja vacío se usa el nombre de la etapa.">Concepto</HelpLabel>
                    <Input id="tracking-cost-concept" name="cost_concept" placeholder="Flete marítimo" />
                  </div>
                </div>

                {state.error ? (
                  <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>
                ) : null}
                <DialogFooter>
                  <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Registrar etapa"}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </RoleGate>
      </div>

      <ol className="space-y-4">
        {stages.map((value) => {
          const event = done.get(value);
          return (
            <li key={value} className="flex gap-3">
              <span className="mt-0.5 shrink-0">
                {event ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Circle className="h-4 w-4 text-muted-foreground/40" />}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className={event ? "text-sm font-medium" : "text-sm text-muted-foreground"}>
                    {VEHICLE_TRACKING_LABELS[value]}
                  </span>
                  {event ? (
                    <span className="text-xs text-muted-foreground">{fmtDate(event.occurred_at)}</span>
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Pendiente</span>
                  )}
                </div>
                {event?.reference ? <p className="truncate text-xs text-muted-foreground">Ref. {event.reference}</p> : null}
                {event?.notes ? <p className="text-xs text-muted-foreground">{event.notes}</p> : null}
                {event?.cost ? (
                  <p className="text-xs font-medium">{fmtMoneyDecimal(event.cost.amount, event.cost.currency)} · {event.cost.type}</p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
