import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate } from "@/lib/format";
import { todayInSantoDomingo } from "@/lib/kyc";
import { canEditModule, canViewModule } from "@/lib/permissions";
import {
  TRAINING_FIRST_YEAR,
  TRAINING_KIND_LABELS,
  TRAINING_LOCATION_LABELS,
  TRAINING_MODALITY_LABELS,
  TRAINING_TOPIC_LABELS,
  formatHours,
  trainingRoleLabel
} from "@/lib/compliance-training";
import { loadTrainingOverview, type TrainingRecord } from "@/lib/compliance-training-data";
import { AddAttendeesButton, RegisterTrainingButton, RemoveTrainingButton } from "./training-actions";

function parseYear(value: string | string[] | undefined, current: number): number {
  const year = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(year) && year >= TRAINING_FIRST_YEAR && year <= current ? year : current;
}

function Summary({ label, value, hint, ok }: { label: string; value: string; hint: string; ok: boolean | null }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-0.5 text-2xl font-bold ${ok === false ? "text-destructive" : ok === true ? "text-success" : ""}`}>{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function SessionRow({ record, personnel, canEdit }: { record: TrainingRecord; personnel: { id: string; fullName: string; role: string }[]; canEdit: boolean }) {
  const removed = record.removedAt !== null;
  return (
    <TableRow className={removed ? "text-muted-foreground" : undefined}>
      <TableCell className="whitespace-nowrap">{fmtDate(record.heldOn)}</TableCell>
      <TableCell className="max-w-72">
        <span className={`font-medium ${removed ? "line-through" : ""}`}>{record.topic}</span>
        <span className="mt-1 block text-xs text-muted-foreground">
          {TRAINING_MODALITY_LABELS[record.modality]} · {TRAINING_LOCATION_LABELS[record.location].toLowerCase()}
        </span>
        {record.topics.length > 0 ? <span className="mt-1 block text-xs text-muted-foreground">{record.topics.map((topic) => TRAINING_TOPIC_LABELS[topic]).join("; ")}</span> : null}
        {removed ? <span className="mt-1 block text-xs">Quitada el {fmtDate(record.removedAt)}: {record.removalReason}</span> : null}
      </TableCell>
      <TableCell><Badge variant={record.kind === "specialized" ? "secondary" : "outline"}>{TRAINING_KIND_LABELS[record.kind]}</Badge></TableCell>
      <TableCell className="whitespace-nowrap text-right">{formatHours(record.hours)}</TableCell>
      <TableCell className="max-w-56">
        {record.trainerName}
        <span className="mt-1 block text-xs text-muted-foreground">{record.trainerCredential}</span>
      </TableCell>
      <TableCell className="max-w-64 text-sm">
        {record.attendees.length === 0 ? "—" : record.attendees.map((attendee) => attendee.name).join(", ")}
      </TableCell>
      <TableCell>
        {canEdit && !removed ? (
          <div className="flex flex-wrap justify-end gap-1">
            <AddAttendeesButton
              trainingId={record.id}
              topic={record.topic}
              personnel={personnel}
              presentIds={record.attendees.map((attendee) => attendee.profileId).filter((id): id is string => id !== null)}
            />
            <RemoveTrainingButton trainingId={record.id} topic={record.topic} />
          </div>
        ) : null}
      </TableCell>
    </TableRow>
  );
}

export default async function TrainingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) return <p>No se encontró el concesionario activo.</p>;
  const role = session.profile.role;
  const today = todayInSantoDomingo();
  const currentYear = Number(today.slice(0, 4));
  const year = parseYear((await searchParams).anio, currentYear);
  const canEdit = canEditModule(role, "compliance");
  const canOpenSettings = canViewModule(role, "settings");

  const admin = createSupabaseAdminClient();
  const { settings, records, personnel, status } = await loadTrainingOverview(admin, dealerId, year);
  const years = [currentYear, currentYear - 1, currentYear - 2].filter((value) => value >= TRAINING_FIRST_YEAR);
  if (!years.includes(year)) years.push(year);
  years.sort((a, b) => b - a);
  const active = records.filter((record) => record.removedAt === null);
  const options = personnel.map((person) => ({ id: person.id, fullName: person.fullName, role: person.role }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Capacitación en prevención de lavado"
        description="Constancia de las capacitaciones del personal y del oficial de cumplimiento, que la DGII puede pedir. Base: Norma General DGII 02-2018, art. 9."
        backHref="/compliance"
        backLabel="Volver a cumplimiento"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2 text-sm" aria-label="Año">
          {years.map((value) => (
            <Link
              key={value}
              href={`/compliance/training?anio=${value}`}
              className={`rounded-md border px-2.5 py-1 ${value === year ? "border-primary bg-primary/10 font-medium" : "text-muted-foreground hover:bg-accent"}`}
              aria-current={value === year ? "true" : undefined}
            >
              {value}
            </Link>
          ))}
        </div>
        {canEdit ? <RegisterTrainingButton today={today} personnel={options} /> : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Summary
          label="Personal con la capacitación general"
          value={`${status.staffCovered} de ${status.staffTotal}`}
          hint={settings.generalMinPerYear === 0 ? "El concesionario no exige capacitación general" : `Mínimo ${settings.generalMinPerYear} al año (art. 9 b)`}
          ok={status.staffTotal === 0 ? null : status.staffCovered === status.staffTotal}
        />
        <Summary
          label="Horas del oficial de cumplimiento"
          value={status.officer.designated ? `${formatHours(status.officer.hours)} de ${formatHours(status.officer.minHours)}` : "Sin oficial"}
          hint={status.officer.designated ? `${status.officer.fullName}: capacitación especializada (art. 9 c)` : "Designa al oficial como usuario en Configuración para llevar sus horas"}
          ok={status.officer.designated ? status.officer.ok : null}
        />
        <Summary label="Capacitaciones del año" value={String(active.length)} hint={`${formatHours(active.reduce((sum, record) => sum + record.hours, 0))} en total`} ok={null} />
      </div>

      {!status.officer.designated ? (
        <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
          No hay un oficial de cumplimiento designado entre los usuarios activos, así que no se pueden contar sus horas.{" "}
          {canOpenSettings ? <Link href="/settings/compliance" className="font-medium underline">Designarlo</Link> : "Pídele al dueño o al administrador que lo designe."}
        </p>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Capacitaciones de {year}</CardTitle>
          <CardDescription>Las quitadas siguen visibles con su motivo, pero no cuentan para el año.</CardDescription>
        </CardHeader>
        <CardContent>
          {records.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay capacitaciones registradas en {year}.</p>
          ) : (
            <Table scrollRegionLabel="Capacitaciones del año">
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tema</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Horas</TableHead>
                  <TableHead>Capacitador</TableHead>
                  <TableHead>Asistentes</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {records.map((record) => <SessionRow key={record.id} record={record} personnel={options} canEdit={canEdit} />)}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Personal que debe capacitarse</CardTitle>
          <CardDescription>
            Usuarios activos con los roles que el concesionario marcó como personal de negocios, comercial o de contacto con el cliente
            {canOpenSettings ? <> (<Link href="/settings/compliance" className="underline">se ajusta en Configuración</Link>)</> : null}.
            Quien falta aparece primero.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {status.staff.length === 0 ? (
            <p className="text-sm text-muted-foreground">Ningún usuario activo tiene un rol marcado como personal que debe capacitarse.</p>
          ) : (
            <Table scrollRegionLabel="Personal y capacitación general">
              <TableHeader>
                <TableRow>
                  <TableHead>Persona</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead className="text-right">Capacitaciones generales</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {status.staff.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.fullName}</TableCell>
                    <TableCell>{trainingRoleLabel(row.role)}</TableCell>
                    <TableCell className="text-right">{row.generalCount} de {row.required}</TableCell>
                    <TableCell><Badge variant={row.ok ? "success" : "destructive"}>{row.ok ? "Al día" : "Pendiente"}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
