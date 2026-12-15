// Tasa de cambio de una venta: valor, fecha a la que corresponde y fuente de la que salió.
// La orden las guarda al crearse y la factura las copia al emitirse (columnas exchange_rate,
// exchange_rate_date y exchange_rate_source). Solo aplican a ventas en USD.

export const EXCHANGE_RATE_SOURCES = ["banco_central", "vehiculo", "manual"] as const;

export type ExchangeRateSource = (typeof EXCHANGE_RATE_SOURCES)[number];

export const EXCHANGE_RATE_SOURCE_LABELS: Record<ExchangeRateSource, string> = {
  banco_central: "Banco Central (BCRD)",
  vehiculo: "Tasa del vehículo (importación)",
  manual: "Manual (escrita por el usuario)"
};

export const EXCHANGE_RATE_META_MISSING_MESSAGE =
  "La tasa de cambio de la orden no tiene fecha ni fuente registradas. Regístralas en el detalle de la orden antes de emitir la factura.";

export function isExchangeRateSource(value: unknown): value is ExchangeRateSource {
  return typeof value === "string" && (EXCHANGE_RATE_SOURCES as readonly string[]).includes(value);
}

/** Etiqueta legible de la fuente; las filas históricas no tienen fuente. */
export function exchangeRateSourceLabel(source: string | null | undefined): string {
  return isExchangeRateSource(source) ? EXCHANGE_RATE_SOURCE_LABELS[source] : "Sin fuente registrada";
}

/**
 * Nombre de la tasa según su fuente, para frases como "Tasa Banco Central: RD$ 61.2500".
 * Sin fuente elegida todavía no se atribuye a nadie: "Tasa de cambio".
 */
export function exchangeRateKindLabel(source: string | null | undefined): string {
  switch (source) {
    case "banco_central":
      return "Tasa Banco Central";
    case "vehiculo":
      return "Tasa del vehículo";
    case "manual":
      return "Tasa manual";
    default:
      return "Tasa de cambio";
  }
}

/** Fecha "YYYY-MM-DD" real (rechaza 2026-02-30). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

export type ExchangeRateMetaInput = {
  saleCurrency: string;
  rate: number | null | undefined;
  date: string | null | undefined;
  source: string | null | undefined;
  /** Fecha de hoy en Santo Domingo (YYYY-MM-DD): la tasa no puede ser de una fecha futura. */
  today: string;
};

export type ExchangeRateMetaResult =
  | { ok: true; date: string | null; source: ExchangeRateSource | null }
  | { ok: false; error: string };

/**
 * Valida la fecha y la fuente de la tasa al crear la orden. En ventas en USD son obligatorias; en el
 * resto de monedas no se guardan (la tasa de una venta en DOP, si existe, es la del CIF del vehículo).
 */
export function validateOrderExchangeRateMeta(input: ExchangeRateMetaInput): ExchangeRateMetaResult {
  if (input.saleCurrency !== "USD") return { ok: true, date: null, source: null };

  const date = (input.date ?? "").trim();
  const source = (input.source ?? "").trim();

  if (!isExchangeRateSource(source)) {
    return { ok: false, error: "Indica la fuente de la tasa de cambio: Banco Central, tasa del vehículo o manual." };
  }
  if (!isIsoDate(date)) {
    return { ok: false, error: "Indica la fecha a la que corresponde la tasa de cambio." };
  }
  if (date > input.today) {
    return { ok: false, error: "La fecha de la tasa de cambio no puede ser futura." };
  }
  if (!(Number(input.rate) > 0)) {
    return { ok: false, error: "Tasa de cambio requerida para esta venta" };
  }
  return { ok: true, date, source };
}

export type ExchangeRateMeta = {
  rate: number | string | null | undefined;
  date: string | null | undefined;
  source: string | null | undefined;
};

/** Una venta en USD con tasa pero sin fecha o sin fuente (órdenes anteriores a esta regla). */
export function exchangeRateMetaIncomplete(meta: ExchangeRateMeta): boolean {
  return Number(meta.rate) > 0 && (!meta.date || !isExchangeRateSource(meta.source));
}

/** Ejemplo: "RD$ 61.2500 por USD · al 2026-12-10 · Fuente: Banco Central (BCRD)". */
export function describeExchangeRate(meta: ExchangeRateMeta, formatDate: (date: string) => string = (date) => date): string {
  const rate = Number(meta.rate);
  if (!(rate > 0)) return "Sin tasa registrada";
  const parts = [`RD$ ${rate.toFixed(4)} por USD`];
  parts.push(meta.date ? `al ${formatDate(meta.date)}` : "sin fecha registrada");
  parts.push(`Fuente: ${exchangeRateSourceLabel(meta.source)}`);
  return parts.join(" · ");
}

export type InvoiceExchangeRate = {
  rate: number | null;
  date: string | null;
  source: ExchangeRateSource | null;
  /** true cuando la tasa sale de la factura (congelada al emitir); false en facturas anteriores a esas columnas. */
  fromInvoice: boolean;
};

/**
 * Tasa que se muestra en una factura. Las facturas nuevas en USD traen su propia tasa, fecha y fuente.
 * Las anteriores no las tienen: se usa la tasa de la orden como referencia, sin fecha ni fuente.
 */
export function resolveInvoiceExchangeRate(
  invoice: { exchange_rate?: number | string | null; exchange_rate_date?: string | null; exchange_rate_source?: string | null },
  order: { exchange_rate?: number | string | null } | null | undefined,
  currency: string
): InvoiceExchangeRate {
  if (currency !== "USD") return { rate: null, date: null, source: null, fromInvoice: false };
  const own = Number(invoice.exchange_rate ?? 0);
  if (own > 0) {
    return {
      rate: own,
      date: invoice.exchange_rate_date ?? null,
      source: isExchangeRateSource(invoice.exchange_rate_source) ? invoice.exchange_rate_source : null,
      fromInvoice: true
    };
  }
  const legacy = Number(order?.exchange_rate ?? 0);
  return { rate: legacy > 0 ? legacy : null, date: null, source: null, fromInvoice: false };
}
