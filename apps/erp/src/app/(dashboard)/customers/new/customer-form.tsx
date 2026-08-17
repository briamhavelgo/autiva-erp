"use client";

import { useActionState, useState } from "react";
import { Button, Checkbox, HelpTooltip, Input, Label, Textarea } from "@autiva/ui/components";
import { validateCedula, validateRnc } from "dgii-ts/validators";
import { createCustomerAction, type ActionResult } from "../actions";
import { formatCedula, formatPhone } from "@/lib/format";
import { HelpLabel } from "@/components/help-label";
import { REFERENCE_LINKS } from "@/lib/reference-links";

const initialState: ActionResult = {};

type CustomerFormData = {
  id?: string; full_name: string; is_company: boolean; cedula?: string | null; rnc?: string | null;
  email: string | null; phone: string | null; address: string | null; notes: string | null;
};

export function CustomerForm({ customer, editAction }: { customer?: CustomerFormData; editAction?: typeof createCustomerAction }) {
  const [state, action, pending] = useActionState(editAction ?? createCustomerAction, initialState);
  const [cedulaMessage, setCedulaMessage] = useState("");
  const [rncMessage, setRncMessage] = useState("");

  return (
    <form action={action} className="space-y-6">
      {customer?.id ? <input type="hidden" name="customer_id" value={customer.id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
           <HelpLabel htmlFor="full_name" help="Nombre completo de la persona o nombre legal/comercial de la empresa.">Nombre completo *</HelpLabel>
          <Input id="full_name" name="full_name" placeholder="Juan Pérez" defaultValue={customer?.full_name} required />
        </div>
        <div className="grid gap-2">
           <HelpLabel htmlFor="cedula" help="Número de cédula dominicana de 11 dígitos para clientes personas. Se valida localmente y se cifra antes de almacenarse." href={REFERENCE_LINKS.cedula} linkLabel="Consultar cédula en DGII">Cédula</HelpLabel>
          <Input id="cedula" name="cedula" placeholder="001-1234567-8" defaultValue={customer?.cedula ?? ""} onChange={(event) => {
            event.currentTarget.value = formatCedula(event.currentTarget.value);
          }} onBlur={(event) => {
            const value = event.currentTarget.value.replace(/\D/g, "");
            setCedulaMessage(value ? (validateCedula(value).valid ? "Formato válido" : "Formato inválido") : "");
          }} />
          {cedulaMessage ? <p className={cedulaMessage === "Formato válido" ? "text-xs text-success" : "text-xs text-destructive"}>{cedulaMessage}</p> : null}
          <p className="text-xs text-muted-foreground">Se cifra con AES-256-GCM antes de almacenarse.</p>
        </div>
        <div className="grid gap-2">
           <HelpLabel htmlFor="rnc" help="Registro Nacional de Contribuyentes de 9 dígitos para clientes empresa. Debe coincidir con el documento fiscal del cliente." href={REFERENCE_LINKS.rnc} linkLabel="Consultar RNC en DGII">RNC (empresa)</HelpLabel>
          <Input id="rnc" name="rnc" placeholder="131234567" defaultValue={customer?.rnc ?? ""} onBlur={(event) => {
            const value = event.currentTarget.value.replace(/\D/g, "");
            setRncMessage(value ? (validateRnc(value).valid ? "Formato válido" : "Formato inválido") : "");
          }} />
          {rncMessage ? <p className={rncMessage === "Formato válido" ? "text-xs text-success" : "text-xs text-destructive"}>{rncMessage}</p> : null}
        </div>
        <div className="grid gap-2">
           <HelpLabel htmlFor="email" help="Correo electrónico para contacto y envío de comunicaciones o documentos.">Email</HelpLabel>
          <Input id="email" name="email" type="email" defaultValue={customer?.email ?? ""} />
        </div>
        <div className="grid gap-2">
           <HelpLabel htmlFor="phone" help="Número telefónico de contacto del cliente en formato dominicano.">Teléfono</HelpLabel>
          <Input id="phone" name="phone" placeholder="809-555-0101" defaultValue={customer?.phone ?? ""} onChange={(event) => {
            event.currentTarget.value = formatPhone(event.currentTarget.value);
          }} />
        </div>
        <div className="grid gap-2">
           <HelpLabel htmlFor="address" help="Dirección física o fiscal del cliente.">Dirección</HelpLabel>
          <Input id="address" name="address" defaultValue={customer?.address ?? ""} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox id="is_company" name="is_company" defaultChecked={customer?.is_company} />
         <Label htmlFor="is_company">Es empresa</Label>
         <HelpTooltip text="Actívalo para tratar al cliente como empresa y usar RNC; déjalo desactivado para una persona y usar cédula." />
      </div>
      <div className="grid gap-2">
         <HelpLabel htmlFor="notes" help="Observaciones internas sobre el cliente que no forman parte de la factura.">Notas</HelpLabel>
        <Textarea id="notes" name="notes" rows={3} defaultValue={customer?.notes ?? ""} />
      </div>
      {state.error ? <p className="text-sm font-medium text-destructive">{state.error}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : customer ? "Actualizar cliente" : "Guardar cliente"}</Button>
    </form>
  );
}
