"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { createLeadAction, type ActionResult } from "@/app/(app)/leads/actions";

const initialState: ActionResult = {};

export function LeadForm() {
  const [state, action, pending] = useActionState(createLeadAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="name">Nombre completo *</Label>
        <Input id="name" name="name" placeholder="Juan Pérez" required />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="phone">Teléfono</Label>
          <Input id="phone" name="phone" placeholder="809-555-0142" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" placeholder="juan@example.com" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="interest_make">Marca de interés</Label>
          <Input id="interest_make" name="interest_make" placeholder="Honda" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="interest_model">Modelo de interés</Label>
          <Input id="interest_model" name="interest_model" placeholder="Civic" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="budget">Presupuesto (DOP)</Label>
          <Input id="budget" name="budget" type="number" inputMode="numeric" placeholder="1200000" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="amount">Oferta (DOP)</Label>
          <Input id="amount" name="amount" type="number" inputMode="numeric" placeholder="1180000" />
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="source">Fuente</Label>
        <Select name="source" defaultValue="walkin">
          <SelectTrigger aria-label="Fuente del lead"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="walkin">Paseo / Visita</SelectItem>
            <SelectItem value="web">Sitio web</SelectItem>
            <SelectItem value="referral">Referido</SelectItem>
            <SelectItem value="social">Redes sociales</SelectItem>
            <SelectItem value="call">Llamada</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Guardando…" : "Crear lead"}
      </Button>
    </form>
  );
}
