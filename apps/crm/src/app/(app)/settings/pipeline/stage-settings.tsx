"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, CardContent, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import {
  createLeadStageAction,
  deleteLeadStageAction,
  updateLeadStageAction,
  type ActionResult
} from "@/app/(app)/leads/actions";
import { LEAD_STAGE_CATEGORIES, type LeadStageConfig } from "@/lib/lead-pipeline";

const initialState: ActionResult = {};
const categoryLabels = new Map<string, string>(LEAD_STAGE_CATEGORIES);

function StageRow({ stage }: { stage: LeadStageConfig }) {
  const [updateState, updateAction, updatePending] = useActionState(updateLeadStageAction.bind(null, stage.stage_key), initialState);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteLeadStageAction, initialState);

  return (
    <Card>
      <CardContent className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end">
        <form action={updateAction} className="contents">
          <input type="hidden" name="stage_key" value={stage.stage_key} />
          <div className="grid gap-1.5">
            <Label htmlFor={`stage-label-${stage.stage_key}`}>Nombre</Label>
            <Input id={`stage-label-${stage.stage_key}`} name="label" defaultValue={stage.label} maxLength={60} required />
            <p className="text-xs text-muted-foreground">Clave: {stage.stage_key} · {categoryLabels.get(stage.category)}</p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`stage-order-${stage.stage_key}`}>Orden</Label>
            <Input id={`stage-order-${stage.stage_key}`} name="sort_order" type="number" min="0" max="10000" step="1" defaultValue={stage.sort_order} required />
          </div>
          <Button type="submit" variant="outline" disabled={updatePending}>
            {updatePending ? "Guardando…" : "Guardar"}
          </Button>
        </form>
        {!stage.is_default ? (
          <form
            action={deleteAction}
            className="sm:col-span-3 sm:flex sm:justify-end"
            onSubmit={(event) => {
              if (!window.confirm(`¿Eliminar la etapa “${stage.label}”? Solo se puede si no tiene prospectos.`)) event.preventDefault();
            }}
          >
            <input type="hidden" name="stage_key" value={stage.stage_key} />
            <Button type="submit" variant="ghost" size="sm" className="text-destructive" disabled={deletePending}>
              <Trash2 className="h-4 w-4" /> {deletePending ? "Eliminando…" : "Eliminar etapa"}
            </Button>
          </form>
        ) : <p className="text-xs text-muted-foreground sm:col-span-3">Etapa predeterminada · protegida</p>}
        {updateState.error || updateState.success ? (
          <p role={updateState.error ? "alert" : "status"} className={`text-sm sm:col-span-3 ${updateState.error ? "text-destructive" : "text-success"}`}>
            {updateState.error ?? updateState.success}
          </p>
        ) : null}
        {deleteState.error || deleteState.success ? (
          <p role={deleteState.error ? "alert" : "status"} className={`text-sm sm:col-span-3 ${deleteState.error ? "text-destructive" : "text-success"}`}>
            {deleteState.error ?? deleteState.success}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function StageSettings({ stages }: { stages: LeadStageConfig[] }) {
  const [state, action, pending] = useActionState(createLeadStageAction, initialState);

  return (
    <div className="space-y-6">
      <Card>
        <CardContent className="p-4">
          <form action={action} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="new-stage-label">Nombre de la etapa</Label>
              <Input id="new-stage-label" name="label" placeholder="Prueba de manejo" maxLength={60} required />
              <p className="text-xs text-muted-foreground">La clave se genera al crearla y permanece estable al cambiar el nombre.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="new-stage-category">Resultado</Label>
              <Select name="category" defaultValue="open">
                <SelectTrigger id="new-stage-category"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {LEAD_STAGE_CATEGORIES.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={pending}>{pending ? "Agregando…" : "Agregar etapa"}</Button>
            {state.error || state.success ? (
              <p role={state.error ? "alert" : "status"} className={`text-sm sm:col-span-3 ${state.error ? "text-destructive" : "text-success"}`}>
                {state.error ?? state.success}
              </p>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <section aria-labelledby="configured-stages-title" className="space-y-3">
        <h2 id="configured-stages-title" className="text-lg font-semibold">Etapas del pipeline</h2>
        {stages.map((stage) => <StageRow key={stage.stage_key} stage={stage} />)}
      </section>
    </div>
  );
}
