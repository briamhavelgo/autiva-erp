"use client";

import { useActionState, useState } from "react";
import { Button, Checkbox, Input, Label, Textarea } from "@autiva/ui/components";
import { validateCedula, validateRnc } from "dgii-ts/validators";
import { createCustomerAction, type ActionResult } from "../actions";
import { formatCedula, formatPhone } from "@/lib/format";

const initialState: ActionResult = {};

export function CustomerForm() {
  const [state, action, pending] = useActionState(createCustomerAction, initialState);
  const [cedulaMessage, setCedulaMessage] = useState("");
  const [rncMessage, setRncMessage] = useState("");

  return (
    <form action={action} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="full_name">Nombre completo *</Label>
          <Input id="full_name" name="full_name" placeholder="Juan Pérez" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="cedula">Cédula</Label>
          <Input id="cedula" name="cedula" placeholder="001-1234567-8" onChange={(event) => {
            event.currentTarget.value = formatCedula(event.currentTarget.value);
          }} onBlur={(event) => {
            const value = event.currentTarget.value.replace(/\D/g, "");
            setCedulaMessage(value ? (validateCedula(value).valid ? "Formato válido" : "Formato inválido") : "");
          }} />
          {cedulaMessage ? <p className={cedulaMessage === "Formato válido" ? "text-xs text-success" : "text-xs text-destructive"}>{cedulaMessage}</p> : null}
          <p className="text-xs text-muted-foreground">Se cifra con AES-256-GCM antes de almacenarse.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="rnc">RNC (empresa)</Label>
          <Input id="rnc" name="rnc" placeholder="131234567" onBlur={(event) => {
            const value = event.currentTarget.value.replace(/\D/g, "");
            setRncMessage(value ? (validateRnc(value).valid ? "Formato válido" : "Formato inválido") : "");
          }} />
          {rncMessage ? <p className={rncMessage === "Formato válido" ? "text-xs text-success" : "text-xs text-destructive"}>{rncMessage}</p> : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="phone">Teléfono</Label>
          <Input id="phone" name="phone" placeholder="809-555-0101" onChange={(event) => {
            event.currentTarget.value = formatPhone(event.currentTarget.value);
          }} />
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
