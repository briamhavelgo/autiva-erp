import { validateDocument } from "./document-validation";
import { isValidDgiiNcf } from "./dgii-606";

/**
 * Constructor del TXT oficial del Formato 608 (comprobantes anulados,
 * NG 07-2018): encabezado + 3 campos delimitados por `|` por registro
 * (`NCF | fecha del comprobante AAAAMMDD | tipo de anulación 01..10`).
 * Puro y determinístico; sin acceso a DB ni red.
 * Los comprobantes electrónicos (E*) no se reportan aquí (anulación e-CF).
 */

export class Dgii608ValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join(" "));
    this.name = "Dgii608ValidationError";
  }
}

function validPeriod(period: string): boolean {
  if (!/^\d{6}$/.test(period)) return false;
  const month = Number(period.slice(4, 6));
  return month >= 1 && month <= 12;
}

// Hora de República Dominicana (America/Santo_Domingo): UTC-4 todo el año, sin horario de verano.
const DR_UTC_OFFSET_HOURS = 4;

/**
 * Límites del período 608 como instantes UTC, medidos en hora local de República Dominicana.
 * Una anulación hecha a las 8:00 p. m. del último día del mes (00:00 UTC del día siguiente)
 * pertenece a ese mes, no al siguiente. Devuelve [inicio, fin): inicio inclusivo, fin exclusivo.
 */
export function dgii608PeriodRange(period: string): { start: string; end: string } {
  if (!validPeriod(period)) throw new Dgii608ValidationError(["El período debe tener formato AAAAMM válido."]);
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(4, 6));
  return {
    start: new Date(Date.UTC(year, month - 1, 1, DR_UTC_OFFSET_HOURS)).toISOString(),
    end: new Date(Date.UTC(year, month, 1, DR_UTC_OFFSET_HOURS)).toISOString()
  };
}

function dateField(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Dgii608ValidationError([`${label}: fecha inválida.`]);
  const [year, month, day] = value.split("-");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Dgii608ValidationError([`${label}: fecha inválida.`]);
  }
  return `${year}${month}${day}`;
}

function field(value: string): string {
  if (/[|\r\n]/.test(value)) throw new Dgii608ValidationError(["Un campo contiene separadores no permitidos para el TXT 608."]);
  return value;
}

export interface Dgii608Cancellation {
  ncf: string;
  issue_date: string;
  cancellation_type: number;
}

export type Dgii608BuildResult = {
  text: string;
  recordCount: number;
  /** Ventas electrónicas (E*) omitidas: su anulación va por el servicio e-CF. */
  excludedEcf: number;
};

const MAX_RECORDS = 4_999;

export function buildDgii608Text(input: {
  issuerDocument: string;
  period: string;
  cancellations: Dgii608Cancellation[];
}): Dgii608BuildResult {
  if (!validPeriod(input.period)) throw new Dgii608ValidationError(["El período debe tener formato AAAAMM válido."]);
  const issuerDocument = input.issuerDocument.replace(/\D/g, "");
  if (![9, 11].includes(issuerDocument.length)) throw new Dgii608ValidationError(["Configura un RNC de 9 dígitos o cédula de 11 dígitos para el emisor."]);
  const issuerKind = issuerDocument.length === 9 ? "rnc" : "cedula";
  if (!validateDocument(issuerDocument, issuerKind).verified) {
    throw new Dgii608ValidationError(["El documento del emisor no supera la validación DGII (RNC/cédula)."]);
  }

  const rows: string[] = [];
  let excludedEcf = 0;
  const cancellations = [...input.cancellations].sort(
    (a, b) => a.issue_date.localeCompare(b.issue_date) || a.ncf.localeCompare(b.ncf)
  );

  for (const cancellation of cancellations) {
    if (cancellation.ncf.startsWith("E")) {
      excludedEcf += 1;
      continue;
    }
    const issues: string[] = [];
    if (!isValidDgiiNcf(cancellation.ncf)) issues.push(`${cancellation.ncf}: NCF inválido.`);
    if (!Number.isInteger(cancellation.cancellation_type) || cancellation.cancellation_type < 1 || cancellation.cancellation_type > 10) {
      issues.push(`${cancellation.ncf}: el tipo de anulación debe estar entre 1 y 10.`);
    }
    if (issues.length) throw new Dgii608ValidationError(issues);

    rows.push([
      field(cancellation.ncf),
      dateField(cancellation.issue_date, `Comprobante ${cancellation.ncf}`),
      String(cancellation.cancellation_type).padStart(2, "0")
    ].join("|"));
  }

  if (!rows.length) {
    throw new Dgii608ValidationError([
      excludedEcf
        ? `No hay comprobantes anulados para ${input.period}; las anulaciones e-CF se tramitan con el servicio de anulación de la DGII.`
        : `No hay comprobantes anulados para ${input.period}. Si el período es informativo, preséntalo en cero desde la OFV.`
    ]);
  }
  if (rows.length > MAX_RECORDS) throw new Dgii608ValidationError(["El 608 admite hasta 4,999 registros por archivo."]);

  return {
    text: [`608|${issuerDocument}|${input.period}|${rows.length}`, ...rows].join("\r\n") + "\r\n",
    recordCount: rows.length,
    excludedEcf
  };
}
