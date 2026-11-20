"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  attemptsLeft, FOLLOWUP_STATUS_LABELS, FOLLOWUP_SURVEY_QUESTIONS, followupTiming, FOLLOWUP_MAX_ATTEMPTS
} from "@/lib/post-sale-followups";
import { recordFollowupAttemptAction } from "./actions";

export interface FollowupItem {
  id: string;
  status: string;
  due_date: string;
  due_label: string;
  attempts_count: number;
  order_no: string;
  customer_name: string;
  customer_phone: string | null;
  vehicle_label: string | null;
  attempts: { attempt_no: number; outcome: string; notes: string | null; attempted_at: string }[];
  survey: {
    experience_comment: string | null;
    had_mechanical_failure: boolean | null;
    failure_details: string | null;
    failure_reported: boolean | null;
    response_time_ok: boolean | null;
    suggestions: string | null;
  } | null;
}

const WRAP = "[overflow-wrap:anywhere]";
const YES_NO_OPTIONS = [{ value: "yes", label: "Sí" }, { value: "no", label: "No" }] as const;
const yesNoLabel = (value: boolean | null) => (value === null ? "—" : value ? "Sí" : "No");

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("es-DO", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Santo_Domingo" }).format(new Date(iso));
}

function Attempts({ attempts }: { attempts: FollowupItem["attempts"] }) {
  if (!attempts.length) return null;
  return (
    <ol className="space-y-0.5 border-l pl-3 text-xs text-muted-foreground">
      {attempts.map((attempt) => (
        <li key={attempt.attempt_no} className={WRAP}>
          Intento {attempt.attempt_no} · {attempt.outcome === "answered" ? "contestó" : "no contestó"} · {formatDateTime(attempt.attempted_at)}
          {attempt.notes ? ` · ${attempt.notes}` : ""}
        </li>
      ))}
    </ol>
  );
}

function YesNo({ name, value, onChange, label }: { name: string; value: string; onChange: (value: string) => void; label: string }) {
  return (
    <fieldset className="grid gap-1">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex gap-4">
        {YES_NO_OPTIONS.map((option) => (
          <label key={option.value} className="flex items-center gap-1.5 text-sm">
            <input type="radio" name={name} value={option.value} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function ContactForm({ item, today }: { item: FollowupItem; today: string }) {
  const action = useToastAction(recordFollowupAttemptAction);
  const [, startTransition] = useTransition();
  const [outcome, setOutcome] = useState("");
  const [values, setValues] = useState({
    notes: "", experience_comment: "", had_mechanical_failure: "", failure_details: "", failure_reported: "", response_time_ok: "", suggestions: ""
  });
  const set = (name: keyof typeof values, value: string) => setValues((current) => ({ ...current, [name]: value }));
  const timing = followupTiming(item.due_date, today);
  const idSuffix = item.id;

  if (timing.kind === "upcoming") {
    return <p className="text-sm text-muted-foreground">Toca contactar a partir del {item.due_label} (faltan {timing.days} día(s)).</p>;
  }

  // onSubmit y no <form action>: React 19 reinicia los formularios con action y se perdía la encuesta si el servidor la rechazaba.
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(() => action.submit(formData));
  };

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 rounded-md border p-3">
      <input type="hidden" name="followup_id" value={item.id} />
      <YesNo name="contacted" label="¿El cliente contestó?" value={outcome === "answered" ? "yes" : outcome === "no_answer" ? "no" : ""} onChange={(value) => setOutcome(value === "yes" ? "answered" : "no_answer")} />
      <input type="hidden" name="outcome" value={outcome} />
      {outcome === "answered" ? (
        <>
          <div className="grid gap-1">
            <Label htmlFor={`experience-${idSuffix}`}>{FOLLOWUP_SURVEY_QUESTIONS.experience}</Label>
            <Textarea id={`experience-${idSuffix}`} name="experience_comment" maxLength={2000} required value={values.experience_comment} onChange={(event) => set("experience_comment", event.target.value)} />
          </div>
          <YesNo name="had_mechanical_failure" label={FOLLOWUP_SURVEY_QUESTIONS.failure} value={values.had_mechanical_failure} onChange={(value) => set("had_mechanical_failure", value)} />
          {values.had_mechanical_failure === "yes" ? (
            <>
              <div className="grid gap-1">
                <Label htmlFor={`failure-${idSuffix}`}>{FOLLOWUP_SURVEY_QUESTIONS.failureDetails}</Label>
                <Textarea id={`failure-${idSuffix}`} name="failure_details" maxLength={2000} required value={values.failure_details} onChange={(event) => set("failure_details", event.target.value)} />
              </div>
              <YesNo name="failure_reported" label={FOLLOWUP_SURVEY_QUESTIONS.failureReported} value={values.failure_reported} onChange={(value) => set("failure_reported", value)} />
            </>
          ) : null}
          <YesNo name="response_time_ok" label={FOLLOWUP_SURVEY_QUESTIONS.responseTime} value={values.response_time_ok} onChange={(value) => set("response_time_ok", value)} />
          <div className="grid gap-1">
            <Label htmlFor={`suggestions-${idSuffix}`}>{FOLLOWUP_SURVEY_QUESTIONS.suggestions}</Label>
            <Textarea id={`suggestions-${idSuffix}`} name="suggestions" maxLength={2000} value={values.suggestions} onChange={(event) => set("suggestions", event.target.value)} />
          </div>
        </>
      ) : null}
      <div className="grid gap-1">
        <Label htmlFor={`notes-${idSuffix}`}>Notas del contacto (opcional)</Label>
        <Input id={`notes-${idSuffix}`} name="notes" maxLength={1000} value={values.notes} onChange={(event) => set("notes", event.target.value)} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" disabled={action.pending || !outcome}>{action.pending ? "Guardando…" : "Registrar contacto"}</Button>
        <span className="text-xs text-muted-foreground">
          Intento {item.attempts_count + 1} de {FOLLOWUP_MAX_ATTEMPTS}. Si no contesta, {attemptsLeft(item.attempts_count) > 1 ? "queda para reintentar." : "el seguimiento se cierra como sin contacto."}
        </span>
      </div>
    </form>
  );
}

export function FollowupsClient({
  pending, closed, canEdit, today
}: { pending: FollowupItem[]; closed: FollowupItem[]; canEdit: boolean; today: string }) {
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader><CardTitle>Por contactar ({pending.length})</CardTitle></CardHeader>
        <CardContent>
          {pending.length === 0 ? <p className="text-sm text-muted-foreground">No hay seguimientos pendientes. Aparecen aquí cuando la gerencia autoriza una entrega.</p> : (
            <ul className="divide-y rounded-md border">
              {pending.map((item) => {
                const timing = followupTiming(item.due_date, today);
                return (
                  <li key={item.id} className="space-y-3 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className={`font-medium ${WRAP}`}>{item.customer_name} <span className="font-normal text-muted-foreground">· {item.order_no}</span></p>
                        <p className="text-sm text-muted-foreground">{[item.vehicle_label, item.customer_phone].filter(Boolean).join(" · ") || "—"}</p>
                      </div>
                      <div className="text-right text-sm">
                        <p>{item.due_label}</p>
                        <Badge variant={timing.kind === "overdue" ? "destructive" : timing.kind === "due" ? "warning" : "outline"}>
                          {timing.kind === "overdue" ? `Atrasado ${timing.days} día(s)` : timing.kind === "due" ? "Toca hoy" : `En ${timing.days} día(s)`}
                        </Badge>
                      </div>
                    </div>
                    <Attempts attempts={item.attempts} />
                    {canEdit ? <ContactForm item={item} today={today} /> : null}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Cerrados recientes ({closed.length})</CardTitle></CardHeader>
        <CardContent>
          {closed.length === 0 ? <p className="text-sm text-muted-foreground">Todavía no hay seguimientos cerrados.</p> : (
            <ul className="divide-y rounded-md border">
              {closed.map((item) => (
                <li key={item.id} className="space-y-2 p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className={`font-medium ${WRAP}`}>{item.customer_name} <span className="font-normal text-muted-foreground">· {item.order_no}</span></p>
                    <Badge variant={item.status === "completed" ? "success" : "secondary"}>{FOLLOWUP_STATUS_LABELS[item.status] ?? item.status}</Badge>
                  </div>
                  {item.survey ? (
                    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                      <div className="sm:col-span-2"><dt className="text-muted-foreground">{FOLLOWUP_SURVEY_QUESTIONS.experience}</dt><dd className={`whitespace-pre-line ${WRAP}`}>{item.survey.experience_comment}</dd></div>
                      <div><dt className="text-muted-foreground">{FOLLOWUP_SURVEY_QUESTIONS.failure}</dt><dd>{yesNoLabel(item.survey.had_mechanical_failure)}</dd></div>
                      {item.survey.had_mechanical_failure ? (
                        <div><dt className="text-muted-foreground">¿Se reportó al departamento?</dt><dd>{yesNoLabel(item.survey.failure_reported)}</dd></div>
                      ) : null}
                      {item.survey.failure_details ? <div className="sm:col-span-2"><dt className="text-muted-foreground">{FOLLOWUP_SURVEY_QUESTIONS.failureDetails}</dt><dd className={`whitespace-pre-line ${WRAP}`}>{item.survey.failure_details}</dd></div> : null}
                      <div><dt className="text-muted-foreground">{FOLLOWUP_SURVEY_QUESTIONS.responseTime}</dt><dd>{yesNoLabel(item.survey.response_time_ok)}</dd></div>
                      {item.survey.suggestions ? <div className="sm:col-span-2"><dt className="text-muted-foreground">Sugerencias</dt><dd className={`whitespace-pre-line ${WRAP}`}>{item.survey.suggestions}</dd></div> : null}
                    </dl>
                  ) : null}
                  <Attempts attempts={item.attempts} />
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
