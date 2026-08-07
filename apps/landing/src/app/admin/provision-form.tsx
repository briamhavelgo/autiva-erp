"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { provisionAction, type ProvisionState } from "./actions";

const initialState: ProvisionState = {};

export function ProvisionForm({ initialEmail, initialName }: { initialEmail?: string; initialName?: string } = {}) {
  const [state, action, pending] = useActionState(provisionAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="email">Email del dueño</Label>
          <Input id="email" name="email" type="email" placeholder="dueno@concesionario.do" defaultValue={initialEmail} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Contraseña temporal</Label>
          <Input id="password" name="password" type="password" placeholder="Mínimo 8 caracteres" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="name">Nombre del concesionario</Label>
          <Input id="name" name="name" placeholder="Autos del Este" defaultValue={initialName} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="slug">Slug</Label>
          <Input id="slug" name="slug" placeholder="autos-del-este" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="plan">Plan</Label>
          <Select name="plan" defaultValue="starter">
            <SelectTrigger id="plan"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="starter">Starter — solo ERP</SelectItem>
              <SelectItem value="pro">Pro — ERP + CRM</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      {state.success ? <p className="text-sm font-medium text-emerald-600">{state.success}</p> : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Provisionando…" : "Crear concesionario"}
      </Button>
    </form>
  );
}
