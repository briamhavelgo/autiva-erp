"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import Link from "next/link";
import { createLeadAction, updateLeadAction, type ActionResult } from "@/app/(app)/leads/actions";
import { LEAD_SOURCE_OPTIONS } from "@/lib/lead-pipeline";

type LeadFormLead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  interest_make: string | null;
  interest_model: string | null;
  budget: number | null;
  budget_currency: "DOP" | "USD";
  amount: number | null;
  amount_currency: "DOP" | "USD";
  assigned_to: string | null;
};

type Assignee = { id: string; full_name: string; role: string; is_active: boolean };

const initialState: ActionResult = {};

export function LeadForm({
  lead,
  assignees,
  currentUserId
}: {
  lead?: LeadFormLead;
  assignees: Assignee[];
  currentUserId?: string;
}) {
  const actionForLead = lead ? updateLeadAction.bind(null, lead.id) : createLeadAction;
  const [state, action, pending] = useActionState(actionForLead, initialState);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="name">Nombre completo *</Label>
        <Input id="name" name="name" placeholder="Juan Pérez" defaultValue={lead?.name} required />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="phone">Teléfono</Label>
          <Input id="phone" name="phone" type="tel" placeholder="809-555-0142" defaultValue={lead?.phone ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="juan@example.com" defaultValue={lead?.email ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="interest_make">Marca de interés</Label>
          <Input id="interest_make" name="interest_make" placeholder="Honda" defaultValue={lead?.interest_make ?? ""} />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="interest_model">Modelo de interés</Label>
          <Input id="interest_model" name="interest_model" placeholder="Civic" defaultValue={lead?.interest_model ?? ""} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="budget">Presupuesto</Label>
          <div className="flex gap-2">
            <Input id="budget" name="budget" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="1200000" defaultValue={lead?.budget ?? ""} />
            <Select name="budget_currency" defaultValue={lead?.budget_currency ?? "DOP"}>
              <SelectTrigger className="w-24" aria-label="Moneda del presupuesto"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="amount">Oferta</Label>
          <div className="flex gap-2">
            <Input id="amount" name="amount" type="number" inputMode="decimal" min="0.01" step="0.01" placeholder="1180000" defaultValue={lead?.amount ?? ""} />
            <Select name="amount_currency" defaultValue={lead?.amount_currency ?? "DOP"}>
              <SelectTrigger className="w-24" aria-label="Moneda de la oferta"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DOP">DOP</SelectItem>
                <SelectItem value="USD">USD</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="source">Fuente</Label>
        <Select name="source" defaultValue={lead?.source ?? "walkin"}>
          <SelectTrigger aria-label="Fuente del lead"><SelectValue /></SelectTrigger>
          <SelectContent>
            {LEAD_SOURCE_OPTIONS.map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="assigned_to">Responsable</Label>
        <Select name="assigned_to" defaultValue={lead?.assigned_to ?? currentUserId ?? "__unassigned"}>
          <SelectTrigger id="assigned_to" aria-label="Responsable del prospecto"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__unassigned">Sin responsable</SelectItem>
            {assignees.map((person) => (
              <SelectItem key={person.id} value={person.id}>
                {person.full_name || "Usuario"}{person.is_active ? "" : " (inactivo)"}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {state.error ? <p role="alert" className="text-sm font-medium text-destructive">{state.error}</p> : null}
      {state.warning ? (
        <div role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-medium">{state.warning}</p>
          <ul className="mt-2 list-inside list-disc">
            {state.duplicates?.map((duplicate) => (
              <li key={duplicate.id}><Link className="underline" href={`/leads/${duplicate.id}`}>{duplicate.name}</Link></li>
            ))}
          </ul>
          <p className="mt-2 text-muted-foreground">Al continuar, se conservarán ambos prospectos.</p>
          <input type="hidden" name="confirm_duplicates" value="on" />
        </div>
      ) : null}
      {state.success ? <p role="status" className="text-sm font-medium text-success">{state.success}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : state.warning ? "Continuar de todos modos" : lead ? "Guardar cambios" : "Crear prospecto"}
      </Button>
    </form>
  );
}
