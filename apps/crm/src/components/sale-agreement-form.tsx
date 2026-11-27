"use client";

import { useActionState, useEffect, useState, useTransition, type FormEvent } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import {
  createSaleAgreementAction,
  updateSaleAgreementAction,
  type AgreementActionResult
} from "@/app/(app)/agreements/actions";
import { AGREEMENT_TYPES, AGREEMENT_TYPE_LABELS, hasBenefitDetails, isAgreementTimeRequired, normalizeCommittedTime, type AgreementType } from "@/lib/sale-agreements";

type Assignee = { id: string; full_name: string };
type OrderOption = { id: string; label: string };
type Agreement = {
  id: string;
  agreement_type: AgreementType;
  description: string;
  conditions: string | null;
  assigned_to: string | null;
  committed_date: string;
  committed_time?: string | null;
  benefit_amount: number | null;
  benefit_quantity: number | null;
  benefit_km_limit: number | null;
  valid_until: string | null;
};

type FormValues = {
  sale_order_id: string;
  agreement_type: string;
  assigned_to: string;
  description: string;
  conditions: string;
  committed_date: string;
  committed_time: string;
  benefit_amount: string;
  benefit_quantity: string;
  benefit_km_limit: string;
  valid_until: string;
};

const numberText = (value: number | null | undefined) => (value === null || value === undefined ? "" : String(value));

export function SaleAgreementForm({
  assignees,
  currentUserId,
  orders,
  defaultOrderId,
  agreement,
  today
}: {
  assignees: Assignee[];
  currentUserId?: string;
  orders?: OrderOption[];
  defaultOrderId?: string;
  agreement?: Agreement;
  today: string;
}) {
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [state, action, pending] = useActionState(
    agreement ? updateSaleAgreementAction.bind(null, agreement.id) : createSaleAgreementAction,
    {} as AgreementActionResult
  );
  const [, startTransition] = useTransition();
  const idSuffix = agreement?.id ?? "new";
  const initialValues: FormValues = {
    sale_order_id: defaultOrderId ?? "",
    agreement_type: agreement?.agreement_type ?? "benefit",
    assigned_to: agreement?.assigned_to ?? currentUserId ?? "",
    description: agreement?.description ?? "",
    conditions: agreement?.conditions ?? "",
    committed_date: agreement?.committed_date ?? "",
    committed_time: normalizeCommittedTime(agreement?.committed_time) ?? "",
    benefit_amount: numberText(agreement?.benefit_amount),
    benefit_quantity: numberText(agreement?.benefit_quantity),
    benefit_km_limit: numberText(agreement?.benefit_km_limit),
    valid_until: agreement?.valid_until ?? ""
  };
  // Todos los campos son controlados: React 19 reinicia el formulario tras cada envío y un campo sin
  // estado propio volvía al valor inicial, descartando lo escrito cuando el servidor rechazaba el envío.
  // Los selectores de Radix guardan su valor en un <select> nativo que el reinicio devuelve al valor con el
  // que se montó (revertía en silencio el responsable al guardar por segunda vez), así que lo que se envía
  // va en campos ocultos que siguen al estado.
  const [values, setValues] = useState<FormValues>(initialValues);
  const [rescheduleReason, setRescheduleReason] = useState("");
  const setValue = (name: keyof FormValues, value: string) =>
    setValues((current) => ({
      ...current,
      [name]: value,
      // Al pasar a un tipo sin beneficio se limpian sus datos: la base no los acepta.
      ...(name === "agreement_type" && !hasBenefitDetails(value) ? { benefit_amount: "", benefit_quantity: "", benefit_km_limit: "", valid_until: "" } : {})
    }));
  const showBenefitDetails = hasBenefitDetails(values.agreement_type);
  const timeRequired = isAgreementTimeRequired(values.agreement_type);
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
      committed_date: agreement.committed_date,
      committed_time: normalizeCommittedTime(agreement.committed_time) ?? "",
      benefit_amount: numberText(agreement.benefit_amount),
      benefit_quantity: numberText(agreement.benefit_quantity),
      benefit_km_limit: numberText(agreement.benefit_km_limit),
      valid_until: agreement.valid_until ?? ""
    }));
  }, [
    agreement?.agreement_type, agreement?.assigned_to, agreement?.description, agreement?.conditions, agreement?.committed_date, agreement?.committed_time,
    agreement?.benefit_amount, agreement?.benefit_quantity, agreement?.benefit_km_limit, agreement?.valid_until
  ]);

  // Se envía con onSubmit y no con <form action>: React 19 reinicia los formularios con action tras cada envío y
  // los campos ocultos vuelven al valor con el que se montaron (la venta elegida quedaba vacía tras un aviso).
  // El botón que envía (p. ej. "Registrar de todos modos") viaja en el FormData igual que con action.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const formData = new FormData(event.currentTarget, submitter instanceof HTMLElement ? submitter : null);
    startTransition(() => action(formData));
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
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
        <Input id={`committed_date-${idSuffix}`} name="committed_date" type="date" min={agreement && values.committed_date === agreement.committed_date ? undefined : today} required value={values.committed_date} onChange={(event) => setValue("committed_date", event.target.value)} />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`committed_time-${idSuffix}`}>{timeRequired ? "Hora comprometida" : "Hora comprometida (opcional)"}</Label>
        <Input id={`committed_time-${idSuffix}`} name="committed_time" type="time" required={timeRequired} value={values.committed_time} onChange={(event) => setValue("committed_time", event.target.value)} />
      </div>
      {showBenefitDetails ? (
        <fieldset className="grid gap-3 rounded-md border p-3 sm:col-span-2 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium">Datos del beneficio o regalo (opcionales)</legend>
          <div className="grid gap-2">
            <Label htmlFor={`benefit_amount-${idSuffix}`}>Monto (RD$)</Label>
            <Input id={`benefit_amount-${idSuffix}`} name="benefit_amount" inputMode="decimal" placeholder="Ej. 1200" value={values.benefit_amount} onChange={(event) => setValue("benefit_amount", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`benefit_quantity-${idSuffix}`}>Cantidad</Label>
            <Input id={`benefit_quantity-${idSuffix}`} name="benefit_quantity" inputMode="numeric" placeholder="Ej. 24 lavados" value={values.benefit_quantity} onChange={(event) => setValue("benefit_quantity", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`benefit_km_limit-${idSuffix}`}>Kilometraje límite</Label>
            <Input id={`benefit_km_limit-${idSuffix}`} name="benefit_km_limit" inputMode="numeric" placeholder="Ej. 5000" value={values.benefit_km_limit} onChange={(event) => setValue("benefit_km_limit", event.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`valid_until-${idSuffix}`}>Vigente hasta</Label>
            <Input id={`valid_until-${idSuffix}`} name="valid_until" type="date" value={values.valid_until} onChange={(event) => setValue("valid_until", event.target.value)} />
          </div>
        </fieldset>
      ) : null}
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
      {state.warning ? <p role="alert" className="rounded-md border border-warning/50 bg-warning/10 p-2 text-sm sm:col-span-2">{state.warning}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success sm:col-span-2">{state.success}</p> : null}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" disabled={pending} className="sm:justify-self-start">
          {pending ? "Guardando…" : agreement ? "Guardar cambios" : "Registrar acuerdo"}
        </Button>
        {!agreement && state.warning ? (
          <Button type="submit" name="confirm_duplicate" value="1" variant="outline" disabled={pending}>Registrar de todos modos</Button>
        ) : null}
      </div>
    </form>
  );
}
