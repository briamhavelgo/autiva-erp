"use client";

import { useState } from "react";
import { Button, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import {
  TRAINING_KINDS,
  TRAINING_KIND_LABELS,
  TRAINING_LOCATIONS,
  TRAINING_LOCATION_LABELS,
  TRAINING_MODALITIES,
  TRAINING_MODALITY_LABELS,
  TRAINING_TOPICS,
  TRAINING_TOPIC_LABELS,
  trainingRoleLabel
} from "@/lib/compliance-training";
import { addTrainingAttendeesAction, registerTrainingAction, removeTrainingAction } from "./actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface AttendeeOption {
  id: string;
  fullName: string;
  role: string;
}

function AttendeePicker({ options, idPrefix, disabledIds = [] }: { options: AttendeeOption[]; idPrefix: string; disabledIds?: string[] }) {
  const selectable = options.filter((option) => !disabledIds.includes(option.id));
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <fieldset className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <legend className="text-sm font-medium">Asistentes con usuario</legend>
        {selectable.length > 0 ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(selected.length === selectable.length ? [] : selectable.map((option) => option.id))}>
            {selected.length === selectable.length ? "Quitar todos" : "Marcar a todos"}
          </Button>
        ) : null}
      </div>
      {options.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay personal activo.</p>
      ) : (
        <ul className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 sm:grid-cols-2">
          {options.map((option) => {
            const already = disabledIds.includes(option.id);
            return (
              <li key={option.id}>
                <label htmlFor={`${idPrefix}-${option.id}`} className={`flex items-center gap-2 text-sm ${already ? "text-muted-foreground" : ""}`}>
                  <input
                    id={`${idPrefix}-${option.id}`}
                    type="checkbox"
                    name="attendee_profile_id"
                    value={option.id}
                    checked={already || selected.includes(option.id)}
                    disabled={already}
                    onChange={(event) => setSelected((current) => (event.target.checked ? [...current, option.id] : current.filter((id) => id !== option.id)))}
                  />
                  <span>{option.fullName} <span className="text-xs text-muted-foreground">· {trainingRoleLabel(option.role)}{already ? " · ya figura" : ""}</span></span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function UnregisteredAttendees({ id }: { id: string }) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>Asistentes sin usuario (opcional)</Label>
      <Textarea id={id} name="attendee_names" rows={3} placeholder={"Un nombre por línea"} />
      <p className="text-xs text-muted-foreground">Personal que asistió y no usa el sistema. Cuenta como constancia, pero no entra al cálculo del personal capacitado.</p>
    </div>
  );
}

export function RegisterTrainingButton({ today, personnel }: { today: string; personnel: AttendeeOption[] }) {
  return (
    <FormDialog
      trigger={<Button>Registrar capacitación</Button>}
      title="Registrar una capacitación"
      description="Deja la constancia de una capacitación que ya se dio (Norma 02-2018, art. 9). No se edita después: si te equivocas, quítala con un motivo y regístrala de nuevo."
      action={registerTrainingAction}
      submitLabel="Registrar"
      contentClassName="sm:max-w-2xl"
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="training-date">Fecha *</Label>
            <Input id="training-date" name="held_on" type="date" max={today} defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="training-hours">Horas *</Label>
            <Input id="training-hours" name="hours" type="number" min="0.5" max="99" step="0.5" inputMode="decimal" required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="training-topic">Tema *</Label>
          <Input id="training-topic" name="topic" minLength={3} maxLength={200} required placeholder="Ej.: Prevención de lavado de activos para el área comercial" autoComplete="off" />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-2">
            <Label htmlFor="training-kind">Tipo *</Label>
            <select id="training-kind" name="kind" className={selectClass} defaultValue="general" required>
              {TRAINING_KINDS.map((kind) => <option key={kind} value={kind}>{TRAINING_KIND_LABELS[kind]}</option>)}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="training-modality">Modalidad *</Label>
            <select id="training-modality" name="modality" className={selectClass} defaultValue="talk" required>
              {TRAINING_MODALITIES.map((modality) => <option key={modality} value={modality}>{TRAINING_MODALITY_LABELS[modality]}</option>)}
            </select>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="training-location">Lugar *</Label>
            <select id="training-location" name="location" className={selectClass} defaultValue="internal" required>
              {TRAINING_LOCATIONS.map((location) => <option key={location} value={location}>{TRAINING_LOCATION_LABELS[location]}</option>)}
            </select>
          </div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="training-trainer">Capacitador *</Label>
            <Input id="training-trainer" name="trainer_name" minLength={2} maxLength={160} required autoComplete="off" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="training-credential">Cómo se acredita *</Label>
            <Input id="training-credential" name="trainer_credential" minLength={3} maxLength={300} required placeholder="Certificación, título o años de experiencia" autoComplete="off" />
          </div>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">La Norma pide un experto acreditado con certificación, título o más de dos años de experiencia en la materia (art. 9, párrafo IV).</p>
        <fieldset className="grid gap-2">
          <legend className="text-sm font-medium">Temas tratados</legend>
          <div className="grid gap-1">
            {TRAINING_TOPICS.map((topic) => (
              <label key={topic} className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="topics" value={topic} className="mt-1" />
                <span>{TRAINING_TOPIC_LABELS[topic]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <AttendeePicker options={personnel} idPrefix="register-attendee" />
        <UnregisteredAttendees id="register-attendee-names" />
        <div className="grid gap-2">
          <Label htmlFor="training-notes">Notas (opcional)</Label>
          <Textarea id="training-notes" name="notes" rows={2} maxLength={500} />
        </div>
      </div>
    </FormDialog>
  );
}

export function AddAttendeesButton({ trainingId, topic, personnel, presentIds }: { trainingId: string; topic: string; personnel: AttendeeOption[]; presentIds: string[] }) {
  return (
    <FormDialog
      trigger={<Button size="sm" variant="outline">Agregar asistentes</Button>}
      title={`Agregar asistentes: ${topic}`}
      description="Para quien asistió y no quedó anotado. A quien ya figura no se le quita nada desde aquí."
      action={addTrainingAttendeesAction}
      hiddenInputs={[{ name: "training_id", value: trainingId }]}
      submitLabel="Agregar"
      contentClassName="sm:max-w-lg"
    >
      <div className="space-y-4">
        <AttendeePicker options={personnel} idPrefix={`add-${trainingId}`} disabledIds={presentIds} />
        <UnregisteredAttendees id={`add-names-${trainingId}`} />
      </div>
    </FormDialog>
  );
}

export function RemoveTrainingButton({ trainingId, topic }: { trainingId: string; topic: string }) {
  return (
    <FormDialog
      trigger={<Button size="sm" variant="ghost">Quitar</Button>}
      title={`Quitar la capacitación: ${topic}`}
      description="La constancia no se borra: queda guardada con el motivo y deja de contar para el año."
      action={removeTrainingAction}
      hiddenInputs={[{ name: "training_id", value: trainingId }]}
      submitLabel="Quitar capacitación"
    >
      <div className="grid gap-2">
        <Label htmlFor={`remove-${trainingId}`}>Motivo *</Label>
        <Textarea id={`remove-${trainingId}`} name="reason" rows={3} minLength={5} maxLength={300} required placeholder="Ej.: se registró dos veces por error" />
      </div>
    </FormDialog>
  );
}
