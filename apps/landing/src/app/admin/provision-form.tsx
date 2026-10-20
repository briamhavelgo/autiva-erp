"use client";

import { useActionState, useState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { provisionAction, type ProvisionState } from "./actions";

const initialState: ProvisionState = {};

export function ProvisionForm({ initialEmail, initialName }: { initialEmail?: string; initialName?: string } = {}) {
  const [state, action, pending] = useActionState(provisionAction, initialState);
  const [copied, setCopied] = useState(false);

  async function copyInvite() {
    if (!state.inviteUrl) return;
    await navigator.clipboard.writeText(state.inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="email">Email del dueño</Label>
          <Input id="email" name="email" type="email" placeholder="dueno@concesionario.do" defaultValue={initialEmail} required />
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
      <p className="text-xs text-muted-foreground">
        El owner recibirá una invitación por correo para crear su propia contraseña. No se define contraseña desde aquí.
      </p>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      {state.success ? <p className="text-sm font-medium text-emerald-600">{state.success}</p> : null}
      {state.inviteUrl ? (
        <div className="grid gap-2 rounded-md border bg-muted/30 p-3">
          <Label htmlFor="invite-url">Enlace de invitación ({state.email})</Label>
          <div className="flex gap-2">
            <Input id="invite-url" readOnly value={state.inviteUrl} className="font-mono text-xs" />
            <Button type="button" variant="outline" onClick={copyInvite}>
              {copied ? "Copiado" : "Copiar"}
            </Button>
          </div>
          {state.emailSent === false ? (
            <p className="text-xs text-amber-600">El correo no salió; usa este enlace como respaldo.</p>
          ) : null}
        </div>
      ) : null}
      <Button type="submit" disabled={pending}>
        {pending ? "Creando…" : "Crear concesionario e invitar owner"}
      </Button>
    </form>
  );
}
