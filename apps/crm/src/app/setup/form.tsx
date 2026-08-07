"use client";

import { useActionState } from "react";
import { Button, Input, Label } from "@eltanque/ui/components";
import { createDealerAction, type SetupState } from "./actions";

const initialState: SetupState = {};

export function SetupForm() {
  const [state, action, pending] = useActionState(createDealerAction, initialState);

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="name">Nombre del concesionario</Label>
        <Input id="name" name="name" placeholder="Autos del Caribe" required />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="slug">Identificador único (slug)</Label>
        <Input id="slug" name="slug" placeholder="autos-del-caribe" required />
        <p className="text-xs text-muted-foreground">Usado para el espacio del concesionario. Solo minúsculas, números y guiones.</p>
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Creando…" : "Crear mi concesionario"}
      </Button>
    </form>
  );
}
