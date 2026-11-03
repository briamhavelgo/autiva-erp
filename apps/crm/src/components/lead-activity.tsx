"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Label, Textarea } from "@autiva/ui/components";
import { addLeadNoteAction, type ActionResult } from "@/app/(app)/leads/actions";

type Activity = {
  id: string;
  activity_type: string;
  actor_id: string;
  created_at: string;
  note: string | null;
  old_stage: string | null;
  new_stage: string | null;
  old_assigned_to: string | null;
  new_assigned_to: string | null;
  reason: string | null;
};

type ProfileName = { id: string; full_name: string | null };

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santo_Domingo"
  }).format(new Date(value));
}

export function LeadActivity({
  leadId,
  activities,
  profiles,
  stageLabels,
  allowNotes
}: {
  leadId: string;
  activities: Activity[];
  profiles: ProfileName[];
  stageLabels: Record<string, string>;
  allowNotes: boolean;
}) {
  const [state, action, pending] = useActionState(addLeadNoteAction.bind(null, leadId), {} as ActionResult);
  const profileNames = new Map(profiles.map(({ id, full_name }) => [id, full_name]));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Seguimiento</CardTitle>
        <CardDescription>Notas y cambios compartidos con el equipo comercial.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {allowNotes ? (
          <form action={action} className="space-y-3">
            <div className="grid gap-2">
              <Label htmlFor="lead-note">Agregar nota</Label>
              <Textarea id="lead-note" name="note" rows={3} maxLength={2000} placeholder="Llamada, visita o próximo paso…" required />
            </div>
            {state.error ? <p role="alert" className="text-sm font-medium text-destructive">{state.error}</p> : null}
            {state.success ? <p role="status" className="text-sm font-medium text-success">{state.success}</p> : null}
            <Button type="submit" size="sm" disabled={pending}>{pending ? "Guardando…" : "Guardar nota"}</Button>
          </form>
        ) : null}

        {activities.length ? (
          <ol className="space-y-4 border-l pl-4">
            {activities.map((activity) => {
              const oldAssignee = activity.old_assigned_to ? profileNames.get(activity.old_assigned_to) || "Usuario" : "Sin responsable";
              const newAssignee = activity.new_assigned_to ? profileNames.get(activity.new_assigned_to) || "Usuario" : "Sin responsable";
              const summary = activity.activity_type === "stage_changed"
                ? `Etapa: ${stageLabels[activity.old_stage ?? ""] ?? activity.old_stage} → ${stageLabels[activity.new_stage ?? ""] ?? activity.new_stage}`
                : activity.activity_type === "assignment_changed"
                  ? `Responsable: ${oldAssignee} → ${newAssignee}`
                  : "Nota de seguimiento";

              return (
                <li key={activity.id} className="relative space-y-1.5">
                  <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-brand bg-background" />
                  <p className="text-sm font-medium">{summary}</p>
                  {activity.note ? <p className="whitespace-pre-wrap text-sm">{activity.note}</p> : null}
                  {activity.reason ? <p className="text-sm"><span className="font-medium">Motivo de pérdida:</span> {activity.reason}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    {profileNames.get(activity.actor_id) || "Usuario del equipo"} · <time dateTime={activity.created_at}>{formatDateTime(activity.created_at)}</time>
                  </p>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
            {allowNotes ? "Todavía no hay notas ni cambios registrados." : "Este prospecto no tiene actividad registrada."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
