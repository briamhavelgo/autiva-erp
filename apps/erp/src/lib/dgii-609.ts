import { validateDocument } from "./document-validation";
import { countryName, isValidCountryCode, isValidDetailForType, SERVICE_DETAILS, SERVICE_TYPES } from "./dgii-609-catalog";

/**
 * Constructor del TXT oficial del Formato 609 (pagos por servicios al
 * exterior, NG 07-2018): encabezado `609|RNC|AAAAMM|N` + 13 campos por
 * registro, replicando la herramienta oficial 2018.5.0:
 * nombre | tipo ID (1 física / 2 jurídica) | ID | país ISO numérico |
 * tipo de servicio | detalle | parte relacionada (1/0) | nº documento |
 * fecha documento | monto | fecha retención ISR | renta presunta | ISR retenido.
 * Puro y determinístico; sin acceso a DB ni red.
 */

export class Dgii609ValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join(" "));
    this.name = "Dgii609ValidationError";
  }
}

function scaledInteger(value: number | string, decimals: number, label: string): bigint {
  const raw = String(value).trim();
  const match = raw.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Dgii609ValidationError([`${label}: monto inválido.`]);

  const whole = match[1]!;
  const fraction = match[2] ?? "";
  const kept = fraction.slice(0, decimals).padEnd(decimals, "0");
  let result = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(kept || "0");
  if (fraction.length > decimals && Number(fraction[decimals]) >= 5) result += 1n;
  return result;
}

function toDopCents(value: number | string, currency: "DOP" | "USD", rate: number | string | null, label: string): bigint {
  const amount = scaledInteger(value, 2, label);
  if (currency === "DOP") return amount;
  const rateMicros = scaledInteger(rate ?? 0, 6, "Tasa de cambio");
  if (rateMicros <= 0n) throw new Dgii609ValidationError(["La tasa de cambio USD debe ser mayor que cero."]);
  return (amount * rateMicros + 500_000n) / 1_000_000n;
}

function money(cents: bigint, label: string): string {
  const value = cents.toString().padStart(3, "0");
  const rendered = `${value.slice(0, -2)}.${value.slice(-2)}`;
  if (rendered.length > 12) throw new Dgii609ValidationError([`${label}: excede los 12 caracteres permitidos por DGII.`]);
  return rendered;
}

function dateField(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Dgii609ValidationError([`${label}: fecha inválida.`]);
  const [year, month, day] = value.split("-");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Dgii609ValidationError([`${label}: fecha inválida.`]);
  }
  return `${year}${month}${day}`;
}

function validPeriod(period: string): boolean {
  if (!/^\d{6}$/.test(period)) return false;
  const month = Number(period.slice(4, 6));
  return month >= 1 && month <= 12;
}

function field(value: string): string {
  if (/[|\r\n]/.test(value)) throw new Dgii609ValidationError(["Un campo contiene separadores no permitidos para el TXT 609."]);
  return value;
}

export interface Dgii609Payment {
  beneficiary_name: string;
  beneficiary_type: 1 | 2;
  beneficiary_id: string;
  country_code: string;
  service_type: number;
  service_detail: number;
  related_party: boolean;
  document_number: string;
  document_date: string;
  currency: "DOP" | "USD";
  exchange_rate: number | string | null;
  amount: number | string;
  renta_presunta: number | string;
  isr_retained: number | string;
  isr_retained_at: string | null;
}

export function buildDgii609Text(input: {
  issuerDocument: string;
  period: string;
  payments: Dgii609Payment[];
}): { text: string; recordCount: number } {
  if (!validPeriod(input.period)) throw new Dgii609ValidationError(["El período debe tener formato AAAAMM válido."]);
  const issuerDocument = input.issuerDocument.replace(/\D/g, "");
  if (![9, 11].includes(issuerDocument.length)) throw new Dgii609ValidationError(["Configura un RNC de 9 dígitos o cédula de 11 dígitos para el emisor."]);
  const issuerKind = issuerDocument.length === 9 ? "rnc" : "cedula";
  if (!validateDocument(issuerDocument, issuerKind).verified) {
    throw new Dgii609ValidationError(["El documento del emisor no supera la validación DGII (RNC/cédula)."]);
  }

  const rows: string[] = [];
  const payments = [...input.payments].sort(
    (a, b) => a.document_date.localeCompare(b.document_date) || a.beneficiary_name.localeCompare(b.beneficiary_name)
  );

  for (const payment of payments) {
    const label = payment.beneficiary_name || "Pago al exterior";
    const issues: string[] = [];
    const name = payment.beneficiary_name.trim();
    if (!name || name.length > 115) issues.push(`${label}: el nombre o razón social debe tener entre 1 y 115 caracteres.`);
    if (payment.beneficiary_type !== 1 && payment.beneficiary_type !== 2) issues.push(`${label}: tipo de identificación inválido.`);
    const id = payment.beneficiary_id.trim();
    if (id.length < 4 || id.length > 20) issues.push(`${label}: la ID tributaria debe tener entre 4 y 20 caracteres.`);
    if (!isValidCountryCode(payment.country_code)) issues.push(`${label}: país de destino inválido (código ISO numérico).`);
    if (!SERVICE_TYPES[payment.service_type]) issues.push(`${label}: tipo de servicio inválido.`);
    else if (!isValidDetailForType(payment.service_type, payment.service_detail)) {
      issues.push(`${label}: el detalle “${SERVICE_DETAILS[payment.service_detail] ?? payment.service_detail}” no corresponde al tipo de servicio seleccionado.`);
    }
    const doc = payment.document_number.trim();
    if (!doc || doc.length > 30) issues.push(`${label}: el número de documento debe tener entre 1 y 30 caracteres.`);
    if (payment.currency === "USD" && Number(payment.exchange_rate ?? 0) <= 0) issues.push(`${label}: falta una tasa de cambio válida.`);
    const isr = toDopCents(payment.isr_retained, payment.currency, payment.exchange_rate, "ISR retenido");
    if (isr > 0n && !payment.isr_retained_at) issues.push(`${label}: falta la fecha de retención del ISR.`);
    if (issues.length) throw new Dgii609ValidationError(issues);

    rows.push([
      field(name),
      String(payment.beneficiary_type),
      field(id),
      field(payment.country_code),
      String(payment.service_type),
      String(payment.service_detail),
      payment.related_party ? "1" : "0",
      field(doc),
      dateField(payment.document_date, `${label}: fecha de documento`),
      money(toDopCents(payment.amount, payment.currency, payment.exchange_rate, "Monto facturado"), "Monto facturado"),
      payment.isr_retained_at ? dateField(payment.isr_retained_at, `${label}: fecha de retención ISR`) : "",
      money(toDopCents(payment.renta_presunta, payment.currency, payment.exchange_rate, "Renta presunta"), "Renta presunta"),
      money(isr, "ISR retenido")
    ].map((value) => field(String(value))).join("|"));
  }

  if (!rows.length) {
    throw new Dgii609ValidationError([
      `No hay pagos al exterior registrados para ${input.period}. Si el período es informativo, preséntalo en cero desde la OFV.`
    ]);
  }
  if (rows.length > 5_000) throw new Dgii609ValidationError(["El 609 admite hasta 5,000 registros por archivo."]);

  return {
    text: [`609|${issuerDocument}|${input.period}|${rows.length}`, ...rows].join("\r\n") + "\r\n",
    recordCount: rows.length
  };
}

export { countryName };
