"use client";

import { useActionState } from "react";
import { Button, Checkbox, Input, Label, Textarea } from "@eltanque/ui/components";
import { createCustomerAction, type ActionResult } from "../actions";

const initialState: ActionResult = {};

export function CustomerForm() {
  const [state, action, pending] = useActionState(createCustomerAction, initialState);

  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="full_name">Nombre completo *</Label>
          <Input id="full_name" name="full_name" placeholder="Juan Pérez" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cedula">Cédula</Label>
          <Input id="cedula" name="cedula" placeholder="001-1234567-8" />
          <p className="text-xs text-muted-foreground">Se cifra con AES-256-GCM antes de almacenarse.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="rnc">RNC (empresa)</Label>
          <Input id="rnc" name="rnc" placeholder="131234567" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="phone">Teléfono</Label>
          <Input id="phone" name="phone" placeholder="809-555-0101" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="address">Dirección</Label>
          <Input id="address" name="address" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="is_company" name="is_company" />
        <Label htmlFor="is_company">Es empresa</Label>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="notes">Notas</Label>
        <Textarea id="notes" name="notes" rows={3} />
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar cliente"}</Button>
    </form>
  );
}
