/** Cuántas facturas recientes se muestran cuando no se filtra por período. */
export const RECENT_DOCUMENTS_LIMIT = 100;

export interface ListPeriodRange {
  /** AAAA-MM, tal como lo entrega `<input type="month">`. */
  period: string;
  /** Primer día del mes (inclusivo), AAAA-MM-DD. */
  from: string;
  /** Primer día del mes siguiente (exclusivo), AAAA-MM-DD. */
  to: string;
}

/**
 * Convierte el parámetro `period` (AAAA-MM) de la URL en el rango de fechas de emisión del mes.
 * La fecha de emisión es una fecha de calendario (sin hora), así que no hay zona horaria que ajustar.
 * Devuelve `null` si falta o no es un mes válido.
 */
export function parseListPeriod(value: string | string[] | undefined): ListPeriodRange | null {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim();
  const match = raw ? /^(\d{4})-(0[1-9]|1[0-2])$/.exec(raw) : null;
  if (!raw || !match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;
  return {
    period: raw,
    from: `${raw}-01`,
    to: `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}-01`
  };
}

/** Aviso cuando la lista de recientes no muestra todo lo registrado; `null` si no hace falta. */
export function recentListNotice(shown: number, total: number): string | null {
  if (total <= shown) return null;
  return `Se muestran las últimas ${shown} de ${total} facturas. Filtra por período para ver las demás.`;
}
