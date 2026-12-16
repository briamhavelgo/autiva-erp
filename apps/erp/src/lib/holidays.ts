// Calendario de feriados para contar días hábiles. Los oficiales (dealer_id nulo) los carga el sistema con las fechas
// que publica el Ministerio de Trabajo cada año; el concesionario puede agregar días no laborables propios.
export interface HolidayRow {
  id: string;
  date: string;
  name: string;
  /** Fecha original cuando el feriado se trasladó al lunes. */
  originalOn: string | null;
  scope: "official" | "dealer";
}

/** Las fechas de todos los feriados, listas para el cálculo de días hábiles. */
export function holidayDates(rows: readonly Pick<HolidayRow, "date">[]): ReadonlySet<string> {
  return new Set(rows.map((row) => row.date));
}

/** Años de la lista que no tienen ningún feriado cargado: ahí los plazos solo descuentan sábados y domingos. */
export function missingHolidayYears(dates: ReadonlySet<string>, years: readonly number[]): number[] {
  const loaded = new Set<number>();
  for (const date of dates) loaded.add(Number(date.slice(0, 4)));
  return [...new Set(years)].filter((year) => !loaded.has(year)).sort((a, b) => a - b);
}

export function holidayYears(rows: readonly Pick<HolidayRow, "date">[]): number[] {
  return [...new Set(rows.map((row) => Number(row.date.slice(0, 4))))].sort((a, b) => b - a);
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isRealIsoDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < 2000 || year > 2100) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export type HolidayInput = { date: string; name: string } | { error: string };

/** Valida un día no laborable propio: fecha real y un nombre corto. */
export function parseHolidayInput(dateValue: unknown, nameValue: unknown): HolidayInput {
  const date = typeof dateValue === "string" ? dateValue.trim() : "";
  if (!isRealIsoDate(date)) return { error: "Elige una fecha válida" };
  const name = typeof nameValue === "string" ? nameValue.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2) return { error: "Escribe el nombre del día no laborable" };
  if (name.length > 120) return { error: "El nombre es demasiado largo (máximo 120 caracteres)" };
  return { date, name };
}
