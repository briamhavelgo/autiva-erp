export type EcfReadinessTone = "warning" | "destructive";

export interface EcfSequenceReadiness {
  type: string;
  remaining: number;
  expiresAt?: string | null;
}

export interface EcfReadinessInput {
  enabled: boolean;
  mandatoryAt?: string | null;
  certificateValidTo?: string | null;
  sequences?: EcfSequenceReadiness[];
  b17?: { remaining: number; validUntil?: string | null } | null;
}

export type EcfReadinessCode =
  | "ecf_mandatory_overdue"
  | "ecf_mandatory_upcoming"
  | "ecf_certificate_expired"
  | "ecf_certificate_expiring"
  | "ecf_sequence_expired"
  | "ecf_sequence_low"
  | "b17_sequence_expired"
  | "b17_sequence_low";

export interface EcfReadinessWarning {
  code: EcfReadinessCode;
  subject: string;
  tone: EcfReadinessTone;
  message: string;
  link: string;
}

const DAY_MS = 86_400_000;
const EXPIRY_WINDOW_DAYS = 30;
const LOW_SEQUENCE_THRESHOLD = 10;

function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^\d{4}-\d{2}-\d{2}/.exec(value);
  return match ? match[0] : null;
}

/** Extrae `valid_to` del `ecf_cert_meta` del dealer. */
export function certificateValidTo(meta: unknown): string | null {
  if (!meta || typeof meta !== "object") return null;
  const value = (meta as { valid_to?: unknown }).valid_to;
  return typeof value === "string" ? value : null;
}

function daysBetween(from: string, to: string): number | null {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / DAY_MS);
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function remainingLabel(remaining: number): string {
  return plural(Math.max(0, Math.trunc(remaining)), "comprobante", "comprobantes");
}

/**
 * Devuelve avisos de preparación e-CF para el owner y para la pantalla de ventas.
 * `today` debe ser una fecha local del dealer en formato YYYY-MM-DD.
 */
export function buildEcfReadinessWarnings(input: EcfReadinessInput, today: string): EcfReadinessWarning[] {
  const warnings: EcfReadinessWarning[] = [];
  const mandatoryAt = dateOnly(input.mandatoryAt);

  if (!input.enabled && mandatoryAt) {
    const days = daysBetween(today, mandatoryAt);
    if (days !== null && days < 0) {
      warnings.push({
        code: "ecf_mandatory_overdue",
        subject: "mandatory",
        tone: "destructive",
        message: `El e-CF es obligatorio desde ${mandatoryAt} y no está configurado; la emisión de NCF B está bloqueada.`,
        link: "/settings"
      });
    } else if (days !== null && days <= EXPIRY_WINDOW_DAYS) {
      warnings.push({
        code: "ecf_mandatory_upcoming",
        subject: "mandatory",
        tone: "warning",
        message: `El e-CF será obligatorio desde ${mandatoryAt} (${plural(days, "día", "días")}). Configura el certificado y los rangos.`,
        link: "/settings"
      });
    }
  }

  if (input.enabled) {
    const certificateValidTo = dateOnly(input.certificateValidTo);
    if (certificateValidTo) {
      const days = daysBetween(today, certificateValidTo);
      if (days !== null && days < 0) {
        warnings.push({
          code: "ecf_certificate_expired",
          subject: "certificate",
          tone: "destructive",
          message: `El certificado e-CF venció el ${certificateValidTo}; las transmisiones a DGII fallarán.`,
          link: "/settings"
        });
      } else if (days !== null && days <= EXPIRY_WINDOW_DAYS) {
        warnings.push({
          code: "ecf_certificate_expiring",
          subject: "certificate",
          tone: "warning",
          message: `El certificado e-CF vence el ${certificateValidTo} (${plural(days, "día", "días")}).`,
          link: "/settings"
        });
      }
    }

    for (const sequence of input.sequences ?? []) {
      const expiresAt = dateOnly(sequence.expiresAt);
      const days = expiresAt ? daysBetween(today, expiresAt) : null;
      if (days !== null && days < 0 && expiresAt) {
        warnings.push({
          code: "ecf_sequence_expired",
          subject: `sequence:${sequence.type}`,
          tone: "destructive",
          message: `El rango ${sequence.type} venció el ${expiresAt}.`,
          link: "/settings"
        });
      } else if (sequence.remaining <= LOW_SEQUENCE_THRESHOLD) {
        warnings.push({
          code: "ecf_sequence_low",
          subject: `sequence:${sequence.type}`,
          tone: "warning",
          message: `Quedan ${remainingLabel(sequence.remaining)} en el rango ${sequence.type}.`,
          link: "/settings"
        });
      }
    }
  }

  if (input.b17) {
    const validUntil = dateOnly(input.b17.validUntil);
    const days = validUntil ? daysBetween(today, validUntil) : null;
    if (days !== null && days < 0 && validUntil) {
      warnings.push({
        code: "b17_sequence_expired",
        subject: "b17",
        tone: "destructive",
        message: `El rango B17 venció el ${validUntil}.`,
        link: "/impuestos/609"
      });
    } else if (input.b17.remaining <= LOW_SEQUENCE_THRESHOLD) {
      warnings.push({
        code: "b17_sequence_low",
        subject: "b17",
        tone: "warning",
        message: `Quedan ${remainingLabel(input.b17.remaining)} en el rango B17.`,
        link: "/impuestos/609"
      });
    }
  }

  return warnings;
}
