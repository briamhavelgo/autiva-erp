import { validateDocument } from "./document-validation";
import { isValidDgiiNcf } from "./dgii-606";

/**
 * Constructor del TXT oficial del Formato 607 (ventas de bienes y servicios,
 * NG 07-2018 / NG 10-18): encabezado + 23 campos delimitados por `|`.
 * Puro y determinístico; sin acceso a DB ni red.
 */

export class Dgii607ValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(issues.join(" "));
    this.name = "Dgii607ValidationError";
  }
}

function scaledInteger(value: number | string, decimals: number, label: string): bigint {
  const raw = String(value).trim();
  const match = raw.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Dgii607ValidationError([`${label}: monto inválido.`]);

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
  if (rateMicros <= 0n) throw new Dgii607ValidationError(["La tasa de cambio USD debe ser mayor que cero."]);
  return (amount * rateMicros + 500_000n) / 1_000_000n;
}

function money(cents: bigint, label: string): string {
  const value = cents.toString().padStart(3, "0");
  const rendered = `${value.slice(0, -2)}.${value.slice(-2)}`;
  if (rendered.length > 12) throw new Dgii607ValidationError([`${label}: excede los 12 caracteres permitidos por DGII.`]);
  return rendered;
}

function dateField(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Dgii607ValidationError([`${label}: fecha inválida.`]);
  const [year, month, day] = value.split("-");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Dgii607ValidationError([`${label}: fecha inválida.`]);
  }
  return `${year}${month}${day}`;
}

function validPeriod(period: string): boolean {
  if (!/^\d{6}$/.test(period)) return false;
  const month = Number(period.slice(4, 6));
  return month >= 1 && month <= 12;
}

function field(value: string): string {
  if (/[|\r\n]/.test(value)) throw new Dgii607ValidationError(["Un campo contiene separadores no permitidos para el TXT 607."]);
  return value;
}

export type Dgii607PaymentSplit = {
  efectivo: number | string;
  transferencia: number | string;
  tarjeta: number | string;
  credito: number | string;
  bonos: number | string;
  permuta: number | string;
  otras: number | string;
};

export interface Dgii607Invoice {
  id: string;
  ncf: string;
  issue_date: string;
  currency: "DOP" | "USD";
  exchange_rate: number | string | null;
  /** Valor de la venta sin ITBIS ni otros impuestos/tasas. */
  monto_facturado: number | string;
  /** Placa/marbete/CO2 u otros impuestos y tasas que forman parte del comprobante. */
  otros_impuestos: number | string;
  itbis_facturado: number | string;
  /** Total del comprobante con impuestos; la suma de las formas de pago debe coincidir. */
  total: number | string;
  customer_document: string | null;
  customer_document_type: 1 | 2 | null;
  payments: Dgii607PaymentSplit;
}

export type Dgii607BuildResult = {
  text: string;
  recordCount: number;
  /** Facturas de consumo (B02/E32) menores a RD$250,000 omitidas por la NG 10-18. */
  excludedConsumo: number;
  excludedAmountDop: number;
  /** Ventas electrónicas (E*) omitidas: la DGII ya las recibió en línea. */
  excludedEcf: number;
};

const CONSUMO_MIN_CENTS = 25_000_000n; // RD$250,000.00

function isConsumoInvoice(ncf: string): boolean {
  return ncf.startsWith("B02") || ncf.startsWith("E32");
}

export function buildDgii607Text(input: {
  issuerDocument: string;
  period: string;
  invoices: Dgii607Invoice[];
}): Dgii607BuildResult {
  if (!validPeriod(input.period)) throw new Dgii607ValidationError(["El período debe tener formato AAAAMM válido."]);
  const issuerDocument = input.issuerDocument.replace(/\D/g, "");
  if (![9, 11].includes(issuerDocument.length)) throw new Dgii607ValidationError(["Configura un RNC de 9 dígitos o cédula de 11 dígitos para el emisor."]);
  const issuerKind = issuerDocument.length === 9 ? "rnc" : "cedula";
  if (!validateDocument(issuerDocument, issuerKind).verified) {
    throw new Dgii607ValidationError(["El documento del emisor inválido: no supera la validación DGII (RNC/cédula)."]);
  }

  const rows: string[] = [];
  let excludedConsumo = 0;
  let excludedAmountDop = 0;
  let excludedEcf = 0;
  const invoices = [...input.invoices].sort((a, b) => a.issue_date.localeCompare(b.issue_date) || a.ncf.localeCompare(b.ncf));

  for (const invoice of invoices) {
    // Las ventas electrónicas (E*) ya fueron reportadas a la DGII en línea: no van en el 607.
    if (invoice.ncf.startsWith("E")) {
      excludedEcf += 1;
      continue;
    }
    if (invoice.currency === "USD" && Number(invoice.exchange_rate ?? 0) <= 0) {
      throw new Dgii607ValidationError([`${invoice.ncf}: falta una tasa de cambio válida.`]);
    }
    const totalDop = toDopCents(invoice.total, invoice.currency, invoice.exchange_rate, "Total de la factura");

    // NG 10-18: las facturas de consumo solo se reportan desde RD$250,000.
    if (isConsumoInvoice(invoice.ncf) && totalDop < CONSUMO_MIN_CENTS) {
      excludedConsumo += 1;
      excludedAmountDop += Number(totalDop) / 100;
      continue;
    }

    const issues: string[] = [];
    if (!isValidDgiiNcf(invoice.ncf)) issues.push(`${invoice.ncf}: NCF inválido.`);
    if (isConsumoInvoice(invoice.ncf) && !invoice.customer_document) {
      issues.push(`${invoice.ncf}: una factura de consumo desde RD$250,000 requiere la identificación del comprador.`);
    }
    if (invoice.customer_document) {
      if (![1, 2].includes(invoice.customer_document_type ?? 0)) issues.push(`${invoice.ncf}: falta el tipo de identificación del comprador.`);
      else {
        const buyerKind = invoice.customer_document_type === 1 ? "rnc" : "cedula";
        if (!validateDocument(invoice.customer_document, buyerKind).verified) {
          issues.push(`${invoice.ncf}: el documento del comprador inválido: no supera la validación DGII (RNC/cédula).`);
        }
      }
    }
    if (issues.length) throw new Dgii607ValidationError(issues);

    const toDop = (value: number | string, label: string) => toDopCents(value, invoice.currency, invoice.exchange_rate, label);
    const efectivo = toDop(invoice.payments.efectivo, "Efectivo");
    const transferencia = toDop(invoice.payments.transferencia, "Cheque/Transferencia/Depósito");
    const tarjeta = toDop(invoice.payments.tarjeta, "Tarjeta Débito/Crédito");
    const credito = toDop(invoice.payments.credito, "Venta a Crédito");
    const bonos = toDop(invoice.payments.bonos, "Bonos o Certificados de Regalo");
    const permuta = toDop(invoice.payments.permuta, "Permuta");
    const otras = toDop(invoice.payments.otras, "Otras Formas de Ventas");
    const paymentTotal = efectivo + transferencia + tarjeta + credito + bonos + permuta + otras;
    if (paymentTotal !== totalDop) {
      throw new Dgii607ValidationError([`${invoice.ncf}: la suma de las formas de pago (${money(paymentTotal, "Formas de pago")}) no coincide con el total de la factura (${money(totalDop, "Total")}).`]);
    }

    const buyerDocument = (invoice.customer_document ?? "").replace(/\D/g, "");
    if (buyerDocument) {
      const expectedLength = invoice.customer_document_type === 1 ? 9 : 11;
      if (buyerDocument.length !== expectedLength) throw new Dgii607ValidationError([`${invoice.ncf}: el documento del comprador no coincide con el tipo seleccionado.`]);
    }

    const values = [
      buyerDocument,
      buyerDocument ? String(invoice.customer_document_type) : "",
      invoice.ncf,
      "",
      "01", // Ingresos por operaciones (no financieros)
      dateField(invoice.issue_date, "Fecha comprobante"),
      "", // Fecha de retención: sin retenciones registradas del lado ventas
      money(toDop(invoice.monto_facturado, "Monto facturado"), "Monto facturado"),
      money(toDop(invoice.itbis_facturado, "ITBIS facturado"), "ITBIS facturado"),
      "0.00", // ITBIS Retenido por Terceros
      "0.00", // ITBIS Percibido: sin régimen de percepción vigente
      "0.00", // Retención de Renta por Terceros
      "0.00", // ISR Percibido: sin régimen de percepción vigente
      "0.00", // Impuesto Selectivo al Consumo
      money(toDop(invoice.otros_impuestos, "Otros impuestos/tasas"), "Otros impuestos/tasas"),
      "0.00", // Monto Propina Legal
      money(efectivo, "Efectivo"),
      money(transferencia, "Cheque/Transferencia/Depósito"),
      money(tarjeta, "Tarjeta Débito/Crédito"),
      money(credito, "Venta a Crédito"),
      money(bonos, "Bonos o Certificados de Regalo"),
      money(permuta, "Permuta"),
      money(otras, "Otras Formas de Ventas")
    ].map((value) => field(value));
    rows.push(values.join("|"));
  }

  if (!rows.length) {
    const notes: string[] = [];
    if (excludedConsumo) notes.push(`Se omitieron ${excludedConsumo} facturas de consumo menores a RD$250,000 según la NG 10-18.`);
    if (excludedEcf) notes.push(`Se omitieron ${excludedEcf} ventas electrónicas (e-CF) ya reportadas a la DGII en línea.`);
    throw new Dgii607ValidationError([
      `No hay operaciones 607 para ${input.period}.${notes.length ? ` ${notes.join(" ")}` : ""}${notes.length ? "" : " Si el período es informativo, preséntalo en cero desde la OFV."}`
    ]);
  }
  if (rows.length > 65_000) throw new Dgii607ValidationError(["El 607 admite hasta 65,000 registros por archivo."]);
  return {
    text: [`607|${issuerDocument}|${input.period}|${rows.length}`, ...rows].join("\r\n") + "\r\n",
    recordCount: rows.length,
    excludedConsumo,
    excludedAmountDop: Math.round(excludedAmountDop * 100) / 100,
    excludedEcf
  };
}
