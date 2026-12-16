"use client";

import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import type { HolidayRow } from "@/lib/holidays";
import { useToastAction } from "@/lib/use-toast-action";
import { addHolidayAction, removeHolidayAction } from "./actions";

function RemoveButton({ holidayId }: { holidayId: string }) {
  const { submit, pending } = useToastAction(removeHolidayAction);
  return (
    <form action={submit}>
      <input type="hidden" name="holiday_id" value={holidayId} />
      <Button type="submit" variant="ghost" size="sm" disabled={pending}>{pending ? "Quitando…" : "Quitar"}</Button>
    </form>
  );
}

// Calendario para contar los días hábiles de los plazos de la Norma 02-2018 (ROS, art. 36; reporte estadístico, art. 30).
export function HolidaysCard({ rows, missingYears }: { rows: HolidayRow[]; missingYears: number[] }) {
  const { submit, pending } = useToastAction(addHolidayAction);
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Feriados y días no laborables</CardTitle>
        <CardDescription>
          Los plazos de la norma se cuentan en días hábiles: de lunes a viernes sin feriados. Los feriados oficiales ya están cargados con las fechas
          que publica el Ministerio de Trabajo cada año (algunos se trasladan al lunes, Ley 139-97). Si se decreta un día no laborable adicional, agrégalo aquí.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {missingYears.length > 0 ? (
          <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
            No hay feriados cargados para {missingYears.join(" ni ")}: los plazos solo descuentan sábados y domingos hasta que se carguen.
          </p>
        ) : null}
        {sorted.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay feriados cargados.</p>
        ) : (
          <ul className="max-h-80 divide-y overflow-y-auto rounded-md border px-3 text-sm">
            {sorted.map((row) => (
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div>
                  <span className="font-medium">{fmtDate(row.date)}</span>
                  <span> · {row.name}</span>
                  {row.originalOn ? <span className="text-xs text-muted-foreground"> · trasladado del {fmtDate(row.originalOn)}</span> : null}
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={row.scope === "official" ? "outline" : "secondary"}>{row.scope === "official" ? "Oficial" : "Propio"}</Badge>
                  {row.scope === "dealer" ? <RemoveButton holidayId={row.id} /> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
        <form action={submit} className="grid gap-3 rounded-md border p-4 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <div className="grid gap-2">
            <Label htmlFor="holiday_on">Fecha *</Label>
            <Input id="holiday_on" name="holiday_on" type="date" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="holiday_name">Motivo *</Label>
            <Input id="holiday_name" name="name" required minLength={2} maxLength={120} placeholder="Ej.: día no laborable decretado" autoComplete="off" />
          </div>
          <Button type="submit" disabled={pending}>{pending ? "Agregando…" : "Agregar día"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}
