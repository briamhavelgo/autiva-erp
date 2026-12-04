// Serie fiscal (secuencias NCF B01, B02, B14 y B15): rango autorizado, vencimiento y avisos.
// Las reglas de verdad las impone la base (`20261201190000_ncf_series_range.sql`); aquí solo se muestran y se avisan.

export interface FiscalSeriesRow {
  id: string;
  ncfType: string;
  prefix: string;
  /** Último número emitido. */
  current: number;
  enabled: boolean;
  rangeStart: number | null;
  rangeEnd: number | null;
  /** `YYYY-MM-DD` */
  expiresAt: string | null;
  authorizationNumber: string | null;
}

export type FiscalSeriesStatus = "ok" | "low" | "expiring" | "exhausted" | "expired" | "disabled";

export const FISCAL_SERIES_STATUS_LABELS: Record<FiscalSeriesStatus, string> = {
  ok: "Vigente",
  low: "Por agotarse",
  expiring: "Por vencer",
  exhausted: "Agotada",
  expired: "Vencida",
  disabled: "Deshabilitada"
};

export const FISCAL_SERIES_STATUS_VARIANTS = {
  ok: "success",
  low: "warning",
  expiring: "warning",
  exhausted: "destructive",
  expired: "destructive",
  disabled: "outline"
} as const;

/** Cuántos números quedan por debajo de los cuales se avisa. */
export const LOW_NUMBERS_THRESHOLD = 50;
/** Con cuántos días de anticipación se avisa del vencimiento. */
export const EXPIRY_WINDOW_DAYS = 30;

const DAY_MS = 86_400_000;

export function daysUntil(today: string, date: string): number | null {
  const from = Date.parse(`${today}T00:00:00Z`);
  const to = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(from) || Number.isNaN(to)) return null;
  return Math.round((to - from) / DAY_MS);
}

export function formatSeriesNumber(prefix: string, ncfType: string, value: number): string {
  return `${prefix || ncfType}${String(value).padStart(8, "0")}`;
}

export interface FiscalSeriesView extends FiscalSeriesRow {
  /** Próximo número que se emitiría. */
  nextNumber: number;
  next: string;
  /** Números que quedan en el rango; `null` si la serie no tiene rango. */
  remaining: number | null;
  daysToExpiry: number | null;
  status: FiscalSeriesStatus;
}

/** Calcula lo que se muestra de una serie: siguiente número, cuántos quedan, días al vencimiento y estado. */
export function fiscalSeriesView(row: FiscalSeriesRow, today: string): FiscalSeriesView {
  const nextNumber = Math.max(row.current + 1, row.rangeStart ?? 1);
  const remaining = row.rangeEnd === null ? null : Math.max(row.rangeEnd - nextNumber + 1, 0);
  const daysToExpiry = row.expiresAt ? daysUntil(today, row.expiresAt) : null;

  let status: FiscalSeriesStatus = "ok";
  if (!row.enabled) status = "disabled";
  else if (daysToExpiry !== null && daysToExpiry < 0) status = "expired";
  else if (remaining !== null && remaining === 0) status = "exhausted";
  else if (remaining !== null && remaining <= LOW_NUMBERS_THRESHOLD) status = "low";
  else if (daysToExpiry !== null && daysToExpiry <= EXPIRY_WINDOW_DAYS) status = "expiring";

  return {
    ...row,
    nextNumber,
    next: formatSeriesNumber(row.prefix, row.ncfType, nextNumber),
    remaining,
    daysToExpiry,
    status
  };
}

/** Propietario y administración cambian la serie; el resto la ve. La base lo vuelve a comprobar. */
export function canEditFiscalSeries(role: string | null | undefined, isSuperadmin = false): boolean {
  return isSuperadmin || role === "owner" || role === "admin";
}

// ---------------------------------------------------------------------------
// Avisos
// ---------------------------------------------------------------------------

export interface FiscalSeriesAlert {
  type: "fiscal_series_expired" | "fiscal_series_exhausted" | "fiscal_series_low" | "fiscal_series_expiring";
  subject: string;
  title: string;
  body: string;
  link: string;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Avisos de las series que están agotadas, vencidas o a punto de estarlo. Una serie deshabilitada o sin rango ni vencimiento no avisa. */
export function buildFiscalSeriesAlerts(rows: FiscalSeriesRow[], today: string): FiscalSeriesAlert[] {
  const alerts: FiscalSeriesAlert[] = [];
  for (const row of rows) {
    const view = fiscalSeriesView(row, today);
    const link = "/impuestos/serie-fiscal";
    const subject = view.ncfType;
    if (view.status === "expired" && row.expiresAt) {
      alerts.push({
        type: "fiscal_series_expired",
        subject,
        title: `Serie fiscal ${subject} vencida`,
        body: `La serie ${subject} venció el ${row.expiresAt}: la emisión está detenida hasta actualizar el vencimiento.`,
        link
      });
    } else if (view.status === "exhausted") {
      alerts.push({
        type: "fiscal_series_exhausted",
        subject,
        title: `Serie fiscal ${subject} agotada`,
        body: `Se usó todo el rango autorizado de la serie ${subject}: la emisión está detenida hasta ampliarlo.`,
        link
      });
    } else {
      if (view.remaining !== null && view.remaining <= LOW_NUMBERS_THRESHOLD && view.status !== "disabled") {
        alerts.push({
          type: "fiscal_series_low",
          subject,
          title: `Serie fiscal ${subject}: quedan pocos números`,
          body: `Quedan ${plural(view.remaining, "comprobante", "comprobantes")} en el rango autorizado de la serie ${subject}.`,
          link
        });
      }
      if (view.daysToExpiry !== null && view.daysToExpiry <= EXPIRY_WINDOW_DAYS && view.status !== "disabled") {
        alerts.push({
          type: "fiscal_series_expiring",
          subject,
          title: `Serie fiscal ${subject} por vencer`,
          body: `La serie ${subject} vence el ${row.expiresAt} (${plural(view.daysToExpiry, "día", "días")}).`,
          link
        });
      }
    }
  }
  return alerts;
}

// ---------------------------------------------------------------------------
// Edición
// ---------------------------------------------------------------------------

export interface FiscalSeriesInput {
  rangeStart: number | null;
  rangeEnd: number | null;
  expiresAt: string | null;
  authorizationNumber: string | null;
  nextNumber: number | null;
  enabled: boolean;
}

export type FiscalSeriesParse = { ok: true; data: FiscalSeriesInput } | { ok: false; error: string };

function optionalInteger(raw: string, label: string): { ok: true; value: number | null } | { ok: false; error: string } {
  const text = raw.trim();
  if (text === "") return { ok: true, value: null };
  if (!/^\d{1,8}$/.test(text)) return { ok: false, error: `${label} debe ser un número entero de hasta 8 dígitos` };
  return { ok: true, value: Number(text) };
}

/** Valida el formulario de edición. Las reglas de fondo (rango, siguiente número, vencimiento) las vuelve a validar la base. */
export function parseFiscalSeriesForm(raw: Record<string, string>): FiscalSeriesParse {
  const start = optionalInteger(raw.range_start ?? "", "El inicio del rango");
  if (!start.ok) return start;
  const end = optionalInteger(raw.range_end ?? "", "El final del rango");
  if (!end.ok) return end;
  const next = optionalInteger(raw.next_number ?? "", "El siguiente número");
  if (!next.ok) return next;

  if ((start.value === null) !== (end.value === null)) return { ok: false, error: "Indica el rango completo (desde y hasta) o déjalo vacío" };
  if (start.value !== null && end.value !== null && (start.value < 1 || end.value < start.value)) {
    return { ok: false, error: "El rango no es válido: el final no puede ser menor que el inicio" };
  }
  if (next.value !== null && next.value < 1) return { ok: false, error: "El siguiente número debe ser mayor que cero" };

  const expiresAt = (raw.expires_at ?? "").trim();
  if (expiresAt !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return { ok: false, error: "El vencimiento no es una fecha válida" };

  const authorization = (raw.authorization_number ?? "").trim();
  if (authorization.length > 60) return { ok: false, error: "El número de autorización no puede superar 60 caracteres" };

  return {
    ok: true,
    data: {
      rangeStart: start.value,
      rangeEnd: end.value,
      expiresAt: expiresAt || null,
      authorizationNumber: authorization || null,
      nextNumber: next.value,
      enabled: raw.enabled === "on" || raw.enabled === "true"
    }
  };
}

/** Los mensajes de la base ya están en español: se muestran tal cual salvo la falta de permiso. */
export function fiscalSeriesErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined): string {
  if (!error) return "No se pudo actualizar la serie fiscal";
  if (error.code === "42501") return "Solo el propietario, administración o SuperAdmin pueden cambiar la serie fiscal";
  if (error.code === "22023" || error.code === "P0002") return error.message ?? "No se pudo actualizar la serie fiscal";
  return "No se pudo actualizar la serie fiscal";
}
