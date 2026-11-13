"use client";

import { useActionState, useEffect, useRef, useState } from "react";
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
  const formRef = useRef<HTMLFormElement>(null);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(
    agreement ? updateSaleAgreementAction.bind(null, agreement.id) : createSaleAgreementAction,
    {} as AgreementActionResult
  );
  const idSuffix = agreement?.id ?? "new";
  // En la edición la fecha y el motivo son controlados: el formulario se reinicia tras cada envío y, si el
  // servidor rechaza el cambio, no se pierde lo escrito. Cambiar la fecha es reprogramar y exige motivo.
  const [committedDate, setCommittedDate] = useState(agreement?.committed_date ?? "");
  const [rescheduleReason, setRescheduleReason] = useState("");
  const rescheduling = Boolean(agreement) && committedDate !== agreement?.committed_date;

  // Tras registrar un acuerdo nuevo se limpia el formulario y se genera otra llave para el siguiente.
  useEffect(() => {
    if (!agreement && state.success) {
      formRef.current?.reset();
      setKey(crypto.randomUUID());
    }
  }, [agreement, state]);

  return (
    <form ref={formRef} action={action} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      {!agreement ? <input type="hidden" name="idempotency_key" value={key} /> : null}
      {!agreement ? (
        <div className="grid gap-2 sm:col-span-2">
          <Label htmlFor={`sale_order_id-${idSuffix}`}>Venta</Label>
          <Select name="sale_order_id" defaultValue={defaultOrderId}>
            <SelectTrigger id={`sale_order_id-${idSuffix}`}><SelectValue placeholder="Selecciona la venta" /></SelectTrigger>
            <SelectContent>
              {(orders ?? []).map((order) => <SelectItem key={order.id} value={order.id}>{order.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor={`agreement_type-${idSuffix}`}>Tipo de acuerdo</Label>
        <Select name="agreement_type" defaultValue={agreement?.agreement_type ?? "benefit"}>
          <SelectTrigger id={`agreement_type-${idSuffix}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            {AGREEMENT_TYPES.map((type) => <SelectItem key={type} value={type}>{AGREEMENT_TYPE_LABELS[type]}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`assigned_to-${idSuffix}`}>Responsable</Label>
        <Select name="assigned_to" defaultValue={agreement?.assigned_to ?? currentUserId}>
          <SelectTrigger id={`assigned_to-${idSuffix}`}><SelectValue placeholder="Selecciona" /></SelectTrigger>
          <SelectContent>
            {assignees.map((person) => <SelectItem key={person.id} value={person.id}>{person.full_name || "Usuario"}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`description-${idSuffix}`}>Descripción</Label>
        <Textarea id={`description-${idSuffix}`} name="description" maxLength={2000} required defaultValue={agreement?.description ?? ""} />
      </div>
      <div className="grid gap-2 sm:col-span-2">
        <Label htmlFor={`conditions-${idSuffix}`}>Condiciones (opcional)</Label>
        <Textarea id={`conditions-${idSuffix}`} name="conditions" maxLength={2000} defaultValue={agreement?.conditions ?? ""} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`committed_date-${idSuffix}`}>Fecha comprometida</Label>
        {agreement ? (
          <Input id={`committed_date-${idSuffix}`} name="committed_date" type="date" required value={committedDate} onChange={(event) => setCommittedDate(event.target.value)} />
        ) : (
          <Input id={`committed_date-${idSuffix}`} name="committed_date" type="date" required defaultValue="" />
        )}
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
