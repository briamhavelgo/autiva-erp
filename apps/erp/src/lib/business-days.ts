// Días hábiles para los plazos de la Norma 02-2018 (ROS: 5 días hábiles, art. 36; reporte estadístico: 15 días
// hábiles del mes siguiente, art. 30). Un día hábil es de lunes a viernes sin los feriados del calendario
// (business_holidays), que se pasa como `holidays`; sin ese conjunto solo se descuentan sábados y domingos.

const DAY_MS = 24 * 60 * 60 * 1000;

function parse(isoDate: string): Date {
  return new Date(`${isoDate}T00:00:00Z`);
}

function format(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function isBusinessDay(isoDate: string, holidays: ReadonlySet<string> = new Set()): boolean {
  const weekday = parse(isoDate).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !holidays.has(isoDate);
}

/** La fecha que queda tras contar `days` días hábiles después de `isoDate` (que puede no ser hábil). */
export function addBusinessDays(isoDate: string, days: number, holidays: ReadonlySet<string> = new Set()): string {
  const date = parse(isoDate);
  let remaining = days;
  while (remaining > 0) {
    date.setTime(date.getTime() + DAY_MS);
    if (isBusinessDay(format(date), holidays)) remaining -= 1;
  }
  return format(date);
}

/**
 * Días hábiles que faltan para `deadline` contando desde `today` (sin incluir el propio día de hoy): 0 es «vence hoy»
 * y un número negativo son los días hábiles que lleva vencido.
 */
export function businessDaysUntil(today: string, deadline: string, holidays: ReadonlySet<string> = new Set()): number {
  if (deadline === today) return 0;
  const forward = deadline > today;
  const start = parse(forward ? today : deadline);
  const end = parse(forward ? deadline : today);
  let count = 0;
  for (let cursor = new Date(start.getTime() + DAY_MS); cursor <= end; cursor = new Date(cursor.getTime() + DAY_MS)) {
    if (isBusinessDay(format(cursor), holidays)) count += 1;
  }
  return forward ? count : -count;
}

/** El n-ésimo día hábil de un mes (`month` de 1 a 12). */
export function nthBusinessDayOfMonth(year: number, month: number, n: number, holidays: ReadonlySet<string> = new Set()): string {
  const firstOfMonth = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`;
  const dayBefore = format(new Date(parse(firstOfMonth).getTime() - DAY_MS));
  return addBusinessDays(dayBefore, n, holidays);
}
