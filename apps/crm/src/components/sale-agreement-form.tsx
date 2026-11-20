"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import {
  createSaleAgreementAction,
  updateSaleAgreementAction,
  type AgreementActionResult
} from "@/app/(app)/agreements/actions";
import { AGREEMENT_TYPES, AGREEMENT_TYPE_LABELS, type AgreementType } from "@/lib/sale-agreements";

type Assignee = { id: string; full_name: string };
type OrderOption = { id: string; label: string };
type Agreement = {
  id: string;
  agreement_type: AgreementType;
  description: string;
  conditions: string | null;
  assigned_to: string | null;
  committed_date: string;
};

type FormValues = {
  sale_order_id: string;
  agreement_type: string;
  assigned_to: string;
  description: string;
  conditions: string;
  committed_date: string;
};

export function SaleAgreementForm({
  assignees,
  currentUserId,
  orders,
  defaultOrderId,
  agreement
}: {
  assignees: Assignee[];
  currentUserId?: string;
  orders?: OrderOption[];
  defaultOrderId?: string;
  agreement?: Agreement;
}) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(
    agreement ? updateSaleAgreementAction.bind(null, agreement.id) : createSaleAgreementAction,
    {} as AgreementActionResult
  );
  const idSuffix = agreement?.id ?? "new";
  const initialValues: FormValues = {
    sale_order_id: defaultOrderId ?? "",
    agreement_type: agreement?.agreement_type ?? "benefit",
    assigned_to: agreement?.assigned_to ?? currentUserId ?? "",
    description: agreement?.description ?? "",
    conditions: agreement?.conditions ?? "",
    committed_date: agreement?.committed_date ?? ""
  };
  // Todos los campos son controlados: React 19 reinicia el formulario tras cada envío y un campo sin
  // estado propio volvía al valor inicial, descartando lo escrito cuando el servidor rechazaba el envío.
  // Los selectores de Radix guardan su valor en un <select> nativo que el reinicio devuelve al valor con el
  // que se montó (revertía en silencio el responsable al guardar por segunda vez), así que lo que se envía
  // va en campos ocultos que siguen al estado.
  const [values, setValues] = useState<FormValues>(initialValues);
  const [rescheduleReason, setRescheduleReason] = useState("");
  const setValue = (name: keyof FormValues, value: string) => setValues((current) => ({ ...current, [name]: value }));
  const rescheduling = Boolean(agreement) && values.committed_date !== agreement?.committed_date;

  // Tras registrar un acuerdo nuevo se limpia el formulario y se genera otra llave para el siguiente.
  useEffect(() => {
    if (!agreement && state.success) {
      setValues({ ...initialValues, sale_order_id: values.sale_order_id });
      setKey(crypto.randomUUID());
    }
    if (agreement && state.success) setRescheduleReason("");
  }, [state]);

  // Tras guardar, la página trae el acuerdo actualizado: el formulario muestra lo guardado.
  useEffect(() => {
    if (!agreement) return;
    setValues((current) => ({
      ...current,
      agreement_type: agreement.agreement_type,
      assigned_to: agreement.assigned_to ?? "",
      description: agreement.description,
      conditions: agreement.conditions ?? "",
      committed_date: agreement.committed_date
    }));
  }, [agreement?.agreement_type, agreement?.assigned_to, agreement?.description, agreement?.conditions, agreement?.committed_date]);

  return (
    <form action={action} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      {!agreement ? <input type="hidden" name="idempotency_key" value={key} /> : null}
      {!agreement ? (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`sale_order_id-${idSuffix}`}>Venta</Label>
          <input type="hidden" name="sale_order_id" value={values.sale_order_id} />
          <Select value={values.sale_order_id} onValueChange={(value) => setValue("sale_order_id", value)}>
            <SelectTrigger id={`sale_order_id-${idSuffix}`}><SelectValue placeholder="Selecciona la venta" /></SelectTrigger>
            <SelectContent>
              {(orders ?? []).map((order) => <SelectItem key={order.id} value={order.id}>{order.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={`agreement_type-${idSuffix}`}>Tipo de acuerdo</Label>
        <input type="hidden" name="agreement_type" value={values.agreement_type} />
        <Select value={values.agreement_type} onValueChange={(value) => setValue("agreement_type", value)}>
          <SelectTrigger id={`agreement_type-${idSuffix}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {AGREEMENT_TYPES.map((type) => <SelectItem key={type} value={type}>{AGREEMENT_TYPE_LABELS[type]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`assigned_to-${idSuffix}`}>Responsable</Label>
        <input type="hidden" name="assigned_to" value={values.assigned_to} />
        <Select value={values.assigned_to} onValueChange={(value) => setValue("assigned_to", value)}>
          <SelectTrigger id={`assigned_to-${idSuffix}`}><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {assignees.map((person) => <SelectItem key={person.id} value={person.id}>{person.full_name || "Usuario"}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`description-${idSuffix}`}>Descripción</Label>
        <Textarea id={`description-${idSuffix}`} name="description" maxLength={2000} required value={values.description} onChange={(event) => setValue("description", event.target.value)} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`conditions-${idSuffix}`}>Condiciones (opcional)</Label>
        <Textarea id={`conditions-${idSuffix}`} name="conditions" maxLength={2000} value={values.conditions} onChange={(event) => setValue("conditions", event.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`committed_date-${idSuffix}`}>Fecha comprometida</Label>
        <Input id={`committed_date-${idSuffix}`} name="committed_date" type="date" required value={values.committed_date} onChange={(event) => setValue("committed_date", event.target.value)} />
      </div>
      {agreement ? (
        <div className="grid gap-2">
          <Label htmlFor={`reschedule_reason-${idSuffix}`}>{rescheduling ? "Motivo de la reprogramación" : "Motivo si cambias la fecha"}</Label>
          <Input
            id={`reschedule_reason-${idSuffix}`}
            name="reschedule_reason"
            maxLength={1000}
            required={rescheduling}
            value={rescheduleReason}
            onChange={(event) => setRescheduleReason(event.target.value)}
            placeholder="Obligatorio al reprogramar"
          />
        </div>
      ) : null}
      {state.error ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success sm:col-span-2">{state.success}</p> : null}
      <Button type="submit" disabled={pending} className="sm:col-span-2 sm:justify-self-start">
        {pending ? "Guardando…" : agreement ? "Guardar cambios" : "Registrar acuerdo"}
      </Button>
    </form>
  );
}
