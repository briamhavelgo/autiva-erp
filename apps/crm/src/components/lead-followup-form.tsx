"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { createLeadFollowupAction, updateLeadFollowupAction, type ActionResult } from "@/app/(app)/leads/actions";
import { FOLLOWUP_TYPE_LABELS, FOLLOWUP_TYPES, formatLocalDateTimeInput } from "@/lib/lead-followups";

type Assignee = { id: string; full_name: string; role: string; is_active: boolean };
type Followup = {
  id: string;
  followup_type: (typeof FOLLOWUP_TYPES)[number];
  assigned_to: string | null;
  scheduled_at: string;
  note: string | null;
};

export function LeadFollowupForm({
  leadId,
  assignees,
  currentUserId,
  followup
}: {
  leadId: string;
  assignees: Assignee[];
  currentUserId?: string;
  followup?: Followup;
}) {
  const actionForFollowup = followup
    ? updateLeadFollowupAction.bind(null, followup.id)
    : createLeadFollowupAction.bind(null, leadId);
  const [state, action, pending] = useActionState(actionForFollowup, {} as ActionResult);
  const currentAssignee = followup?.assigned_to
    ? assignees.find(({ id }) => id === followup.assigned_to)
    : null;

  return (
    <form action={action} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      <div className="grid gap-2">
        <Label htmlFor={`followup_type-${followup?.id ?? leadId}`}>Tipo</Label>
        <Select name="followup_type" defaultValue={followup?.followup_type ?? "call"}>
          <SelectTrigger id={`followup_type-${followup?.id ?? leadId}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {FOLLOWUP_TYPES.map((type) => <SelectItem key={type} value={type}>{FOLLOWUP_TYPE_LABELS[type]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`assigned_to-${followup?.id ?? leadId}`}>Responsable</Label>
        <Select name="assigned_to" defaultValue={followup ? followup.assigned_to ?? "__unassigned" : currentUserId ?? "__unassigned"}>
          <SelectTrigger id={`assigned_to-${followup?.id ?? leadId}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {followup ? <SelectItem value="__unassigned">Sin responsable</SelectItem> : null}
            {currentAssignee && !currentAssignee.is_active ? (
              <SelectItem value={currentAssignee.id}>{currentAssignee.full_name || "Usuario"} (inactivo)</SelectItem>
            ) : null}
            {assignees.filter(({ is_active }) => is_active).map((person) => (
              <SelectItem key={person.id} value={person.id}>{person.full_name || "Usuario"}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`scheduled_at-${followup?.id ?? leadId}`}>Fecha y hora (Santo Domingo)</Label>
        <Input
          id={`scheduled_at-${followup?.id ?? leadId}`}
          name="scheduled_at"
          type="datetime-local"
          defaultValue={followup ? formatLocalDateTimeInput(followup.scheduled_at) : ""}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`note-${followup?.id ?? leadId}`}>Nota (opcional)</Label>
        <Textarea id={`note-${followup?.id ?? leadId}`} name="note" maxLength={2000} defaultValue={followup?.note ?? ""} />
      </div>
      {state.error ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success sm:col-span-2">{state.success}</p> : null}
      <Button type="submit" disabled={pending} className="sm:col-span-2 sm:justify-self-start">
        {pending ? "Guardando…" : followup ? "Guardar cambios" : "Agregar a la agenda"}
      </Button>
    </form>
  );
}
