"use client";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { MIN_TRAINING_GENERAL_SESSIONS, MIN_TRAINING_OFFICER_HOURS, TRAINING_ROLE_OPTIONS, type TrainingSettings } from "@/lib/compliance-training";
import { useToastAction } from "@/lib/use-toast-action";
import { saveTrainingSettingsAction } from "./actions";

// Capacitación anual del art. 9 de la Norma 02-2018. Cada concesionario puede configurar metas por encima del mínimo.
export function TrainingSettingsCard({ settings }: { settings: TrainingSettings }) {
  const { submit, pending } = useToastAction(saveTrainingSettingsAction);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Capacitación anual</CardTitle>
        <CardDescription>
          La Norma pide capacitación general una vez al año al personal de negocios, comercial y de contacto con el cliente, y 12 horas anuales de capacitación
          especializada al oficial de cumplimiento (art. 9). Con estos datos el panel de capacitación marca quién falta y el sistema avisa desde octubre.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="training_officer_min_hours">Horas anuales del oficial *</Label>
              <Input id="training_officer_min_hours" name="training_officer_min_hours" type="number" min={MIN_TRAINING_OFFICER_HOURS} max="200" step="0.1" inputMode="decimal" defaultValue={settings.officerMinHours} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="training_general_min_per_year">Capacitaciones generales al año por persona *</Label>
              <Input id="training_general_min_per_year" name="training_general_min_per_year" type="number" min={MIN_TRAINING_GENERAL_SESSIONS} max="12" step="1" inputMode="numeric" defaultValue={settings.generalMinPerYear} required />
            </div>
          </div>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">Roles que deben recibir la capacitación general</legend>
            <div className="grid gap-1 sm:grid-cols-4">
              {TRAINING_ROLE_OPTIONS.map((option) => (
                <label key={option.value} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="training_staff_roles" value={option.value} defaultChecked={settings.staffRoles.includes(option.value)} />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar ajustes de capacitación"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
