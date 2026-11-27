"use client";

import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import {
  addAgreementStepAction,
  completeAgreementEvidenceUploadAction,
  changeAgreementStatusAction,
  prepareAgreementEvidenceUploadAction,
  setAgreementStepDoneAction,
  type AgreementActionResult
} from "@/app/(app)/agreements/actions";
import { createSupabaseBrowserClient } from "@autiva/database/supabase-browser";
import { agreementEditChanges, agreementRescheduleChange, AGREEMENT_TYPE_LABELS, EVENT_LABELS, formatCalendarDate, hasBenefitDetails, normalizeCommittedTime, stepProgress } from "@/lib/sale-agreements";

type Step = { id: string; title: string; status: string; assigned_to: string | null };
type Evidence = { id: string; file_name: string; description: string | null; step_id: string | null; size_bytes: number };
type AgreementEvent = { id: string; event_type: string; reason: string | null; meta?: unknown; created_at: string; actor_name: string };

// Un texto largo sin espacios no debe ensanchar la página.
const WRAP = "[overflow-wrap:anywhere]";

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(new Date(value));
}

function formatSize(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function Feedback({ state }: { state: AgreementActionResult }) {
  return (
    <>
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success">{state.success}</p> : null}
    </>
  );
}

function StepRow({ step, assigneeName, locked }: { step: Step; assigneeName: string | null; locked: boolean }) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<AgreementActionResult>({});
  const done = step.status === "done";
  return (
    <li className="flex flex-wrap items-center gap-2 py-1.5 text-sm">
      <Button
        type="button"
        size="sm"
        variant={done ? "secondary" : "outline"}
        disabled={pending || locked}
        aria-pressed={done}
        aria-label={`${done ? "Reabrir" : "Completar"} paso: ${step.title}`}
        onClick={() => startTransition(async () => setMessage(await setAgreementStepDoneAction(step.id, !done)))}
      >
        {done ? "✓ Hecho" : "Pendiente"}
      </Button>
      <span className={`min-w-0 ${WRAP} ${done ? "text-muted-foreground line-through" : ""}`}>{step.title}</span>
      {assigneeName ? <span className="text-xs text-muted-foreground">· {assigneeName}</span> : null}
      {message.error ? <span role="alert" className="text-xs text-destructive">{message.error}</span> : null}
    </li>
  );
}

function AddStepForm({ agreementId, assignees }: { agreementId: string; assignees: { id: string; full_name: string }[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, action, pending] = useActionState(addAgreementStepAction.bind(null, agreementId), {} as AgreementActionResult);
  useEffect(() => {
    if (state.success) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
      <div className="grid gap-1">
        <Label htmlFor={`step-title-${agreementId}`}>Nuevo paso</Label>
        <Input id={`step-title-${agreementId}`} name="title" maxLength={300} required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`step-assignee-${agreementId}`}>Responsable</Label>
        <Select name="assigned_to" defaultValue="__none">
          <SelectTrigger id={`step-assignee-${agreementId}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Sin responsable</SelectItem>
            {assignees.map((person) => <SelectItem key={person.id} value={person.id}>{person.full_name || "Usuario"}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Agregando…" : "Agregar paso"}</Button>
      <div className="sm:col-span-3"><Feedback state={state} /></div>
    </form>
  );
}

function StatusForm({
  agreementId,
  kind,
  today,
  pendingSteps,
  blockedReason,
  onDone
}: {
  agreementId: string;
  kind: "fulfill" | "cancel" | "reopen";
  today: string;
  pendingSteps?: number;
  /** Regla del negocio que hoy impide cerrar (evidencia faltante, pasos pendientes sin gerencia). */
  blockedReason?: string | null;
  /** Se llama con el mensaje de éxito: al cambiar el estado este formulario desaparece y su aviso con él. */
  onDone?: (message: string) => void;
}) {
  const [state, action, pending] = useActionState(
    async (previous: AgreementActionResult, formData: FormData) => {
      const result = await changeAgreementStatusAction(agreementId, kind, previous, formData);
      if (result.success) onDone?.(result.success);
      return result;
    },
    {} as AgreementActionResult
  );
  const id = `${kind}-${agreementId}`;
  const label = kind === "fulfill" ? "Marcar cumplido" : kind === "cancel" ? "Cancelar acuerdo" : "Reabrir acuerdo";
  const reasonLabel =
    kind === "fulfill"
      ? pendingSteps ? `Motivo (obligatorio: hay ${pendingSteps} paso(s) pendiente(s))` : "Motivo (opcional)"
      : kind === "cancel" ? "Motivo de la cancelación" : "Motivo de la reapertura";
  return (
    <form action={action} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      {kind === "fulfill" ? (
        <div className="grid gap-1">
          <Label htmlFor={`${id}-date`}>Fecha real de cumplimiento</Label>
          <Input id={`${id}-date`} name="fulfilled_on" type="date" max={today} defaultValue={today} required />
        </div>
      ) : null}
      <div className={`grid gap-1 ${kind === "fulfill" ? "" : "sm:col-span-2"}`}>
        <Label htmlFor={`${id}-reason`}>{reasonLabel}</Label>
        <Textarea id={`${id}-reason`} name="reason" maxLength={1000} required={kind !== "fulfill" || Boolean(pendingSteps)} rows={2} />
      </div>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant={kind === "cancel" ? "destructive" : "default"} disabled={pending || Boolean(blockedReason)}>
          {pending ? "Guardando…" : label}
        </Button>
        {blockedReason ? <p className="text-sm text-muted-foreground">{blockedReason}</p> : null}
        <Feedback state={state} />
      </div>
    </form>
  );
}

function EvidenceUpload({ agreementId, steps }: { agreementId: string; steps: Step[] }) {
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState<AgreementActionResult>({});
  const [pending, setPending] = useState(false);
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      setState({ error: "Selecciona un archivo" });
      return;
    }
    const input = {
      fileName: file.name,
      contentType: file.type,
      size: file.size,
      description: String(formData.get("description") ?? ""),
      stepId: String(formData.get("step_id") ?? "").replace(/^__none$/, "")
    };

    setPending(true);
    setState({});
    try {
      const prepared = await prepareAgreementEvidenceUploadAction(agreementId, input);
      if (prepared.error || !prepared.path || !prepared.token) {
        setState({ error: prepared.error ?? "No se pudo preparar la carga del archivo" });
        return;
      }
      const { error: uploadError } = await createSupabaseBrowserClient()
        .storage.from("agreement-evidence")
        .uploadToSignedUrl(prepared.path, prepared.token, file, { contentType: file.type });
      if (uploadError) {
        setState({ error: "No se pudo guardar el archivo" });
        return;
      }
      const result = await completeAgreementEvidenceUploadAction(agreementId, { ...input, path: prepared.path });
      setState(result);
      if (result.success) form.reset();
    } catch {
      setState({ error: "No se pudo guardar el archivo" });
    } finally {
      setPending(false);
    }
  };
  return (
    <form ref={formRef} onSubmit={handleSubmit} className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <div className="grid gap-1">
        <Label htmlFor={`ev-file-${agreementId}`}>Archivo (PDF, JPEG, PNG o WEBP, máx. 10 MB)</Label>
        <Input id={`ev-file-${agreementId}`} name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required />
      </div>
      <div className="grid gap-1">
        <Label htmlFor={`ev-step-${agreementId}`}>Paso relacionado (opcional)</Label>
        <Select name="step_id" defaultValue="__none">
          <SelectTrigger id={`ev-step-${agreementId}`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__none">Todo el acuerdo</SelectItem>
            {steps.map((step) => <SelectItem key={step.id} value={step.id}>{step.title}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1 sm:col-span-2">
        <Label htmlFor={`ev-desc-${agreementId}`}>Descripción (opcional)</Label>
        <Input id={`ev-desc-${agreementId}`} name="description" maxLength={300} />
      </div>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" variant="outline" disabled={pending}>{pending ? "Subiendo…" : "Adjuntar evidencia"}</Button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function SaleAgreementFollowthrough({
  agreement,
  steps,
  evidence,
  events,
  assignees,
  today,
  canReopen,
  canCancel,
  canManage,
  currentUserId
}: {
  agreement: { id: string; status: string; agreement_type: string; fulfilled_on: string | null; status_reason: string | null };
  steps: Step[];
  evidence: Evidence[];
  events: AgreementEvent[];
  assignees: { id: string; full_name: string }[];
  today: string;
  canReopen: boolean;
  /** Solo el gerente o el administrador cancelan un acuerdo. */
  canCancel: boolean;
  /** El responsable, quien lo registró y la gerencia gestionan pasos, evidencia y cierre. */
  canManage: boolean;
  currentUserId: string;
}) {
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const progress = stepProgress(steps);
  const names = new Map(assignees.map((person) => [person.id, person.full_name]));
  const isPending = agreement.status === "pending";
  const stepTitles = new Map(steps.map((step) => [step.id, step.title]));
  // La gerencia es la única que autoriza cerrar con pasos pendientes; un beneficio o regalo exige evidencia.
  const fulfilBlockedReason =
    hasBenefitDetails(agreement.agreement_type) && evidence.length === 0
      ? "Adjunta la evidencia (foto o documento firmado) antes de cumplir un beneficio o regalo."
      : progress.pending > 0 && !canReopen
        ? "Hay pasos pendientes: solo la gerencia puede autorizar el cierre."
        : null;

  return (
    <div className="mt-3 space-y-4 text-sm">
      <section aria-label="Pasos" className="space-y-2">
        <h3 className="font-medium">
          Pasos{progress.total ? ` · ${progress.done} de ${progress.total} completados` : ""}
        </h3>
        {steps.length === 0 ? <p className="text-muted-foreground">Sin pasos registrados.</p> : (
          <ul className="divide-y rounded-md border px-3">
            {steps.map((step) => (
              <StepRow key={step.id} step={step} assigneeName={step.assigned_to ? names.get(step.assigned_to) ?? "Usuario" : null} locked={!isPending || (!canManage && step.assigned_to !== currentUserId)} />
            ))}
          </ul>
        )}
        {isPending && canManage ? <AddStepForm agreementId={agreement.id} assignees={assignees} /> : null}
      </section>

      <section aria-label="Evidencia" className="space-y-2">
        <h3 className="font-medium">Evidencia privada</h3>
        {evidence.length === 0 ? <p className="text-muted-foreground">Sin archivos adjuntos.</p> : (
          <ul className="divide-y rounded-md border px-3">
            {evidence.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                <span className="min-w-0">
                  <a href={`/agreements/evidence/${item.id}`} className="text-primary underline-offset-2 hover:underline" target="_blank" rel="noopener noreferrer">{item.file_name}</a>
                  <span className="text-xs text-muted-foreground"> · {formatSize(item.size_bytes)}{item.step_id ? ` · ${stepTitles.get(item.step_id) ?? "paso"}` : ""}</span>
                  {item.description ? <span className={`block text-xs text-muted-foreground ${WRAP}`}>{item.description}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
        {agreement.status !== "cancelled" && canManage ? <EvidenceUpload agreementId={agreement.id} steps={steps} /> : null}
      </section>

      <section aria-label="Estado" className="space-y-2">
        <h3 className="font-medium">Cierre del acuerdo</h3>
        {statusNotice ? <p role="status" className="text-sm text-success">{statusNotice}</p> : null}
        {agreement.status === "fulfilled" ? (
          <p className={WRAP}>Cumplido el {agreement.fulfilled_on ? formatCalendarDate(agreement.fulfilled_on) : "—"}{agreement.status_reason ? ` · ${agreement.status_reason}` : ""}</p>
        ) : null}
        {agreement.status === "cancelled" ? <p className={WRAP}>Cancelado · {agreement.status_reason}</p> : null}
        {isPending && !canManage ? (
          <p className="text-muted-foreground">Solo el responsable, quien registró el acuerdo o la gerencia pueden cerrarlo.</p>
        ) : isPending ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <StatusForm agreementId={agreement.id} kind="fulfill" today={today} pendingSteps={progress.pending} blockedReason={fulfilBlockedReason} onDone={setStatusNotice} />
            {canCancel ? (
              <StatusForm agreementId={agreement.id} kind="cancel" today={today} onDone={setStatusNotice} />
            ) : (
              <p className="text-muted-foreground">Solo el gerente o el administrador puede cancelar un acuerdo.</p>
            )}
          </div>
        ) : canReopen ? (
          <StatusForm agreementId={agreement.id} kind="reopen" today={today} onDone={setStatusNotice} />
        ) : (
          <p className="text-muted-foreground">Solo owner, admin o gerente puede reabrir un acuerdo cerrado.</p>
        )}
      </section>

      <section aria-label="Historial" className="space-y-2">
        <h3 className="font-medium">Historial</h3>
        <ol className="space-y-1 border-l pl-3">
          {events.map((event) => {
            const change = event.event_type === "rescheduled" ? agreementRescheduleChange(event.meta) : null;
            const edits = agreementEditChanges(event.meta);
            return (
              <li key={event.id}>
                <span className="font-medium">{EVENT_LABELS[event.event_type] ?? event.event_type}</span>
                {change ? <span> · de {formatCalendarDate(change.from)} a {formatCalendarDate(change.to)}</span> : null}
                <span className="text-muted-foreground"> · {formatDateTime(event.created_at)} · {event.actor_name}</span>
                {event.reason ? <span className={`block text-muted-foreground ${WRAP}`}>Motivo: {event.reason}</span> : null}
                {edits.map(({ field, from, to }) => {
                  const label = field === "agreement_type" ? "Tipo" : field === "description" ? "Descripción" : field === "conditions" ? "Condiciones" : field === "committed_time" ? "Hora" : "Responsable";
                  const value = (item: string | null) => field === "agreement_type"
                    ? AGREEMENT_TYPE_LABELS[item as keyof typeof AGREEMENT_TYPE_LABELS] ?? item ?? "Sin valor"
                    : field === "assigned_to"
                      ? item ? names.get(item) ?? "Usuario" : "Sin responsable"
                      : field === "committed_time"
                        ? normalizeCommittedTime(item) ?? "Sin hora"
                        : item ?? "Sin valor";
                  return <span key={field} className={`block text-muted-foreground ${WRAP}`}>{label}: {value(from)} → {value(to)}</span>;
                })}
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
