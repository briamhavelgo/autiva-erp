export interface Dgii606Document {
  invoice_itbis_retained?: number;
  invoice_isr_retained?: number;
  invoice_isr_retention_type?: number | null;
  id: string;
  supplier_name: string;
  supplier_document: string | null;
  supplier_document_type: number | null;
  ncf: string;
  modified_ncf: string | null;
  issue_date: string;
  expense_type: number;
  currency: "DOP" | "USD";
  exchange_rate: number | string;
  amount_services: number | string;
  amount_goods: number | string;
  itbis_facturado: number | string;
  itbis_proportionality: number | string;
  itbis_to_cost: number | string;
  itbis_perceived: number | string;
  isr_perceived: number | string;
  isc: number | string;
  other_taxes: number | string;
  legal_tip: number | string;
  default_payment_form: number;
  ecf_status: string;
  // nullable: los B17 usan su propio comprobante como soporte (migración 20261016182137)
  source_file_path: string | null;
}

export interface Dgii606Payment {
  document_id: string;
  paid_at: string;
  amount_paid: number | string;
  payment_form: number;
  exchange_rate: number | string;
  itbis_retained: number | string;
  isr_retention_type: number | null;
  isr_retained: number | string;
}

import { validateDocument } from "./document-validation";
import { supplierDocumentKind } from "./supplier-credit-note";

/** Errores de un documento concreto del 606; permiten excluirlo del archivo y seguir con el resto. */
export type Dgii606DocumentIssue = {
  document_id: string;
  ncf: string;
  issues: string[];
};

export class Dgii606ValidationError extends Error {
  constructor(public readonly issues: string[], public readonly documentIssues: Dgii606DocumentIssue[] = []) {
    super(issues.join(" "));
    this.name = "Dgii606ValidationError";
  }
}

function scaledInteger(value: number | string, decimals: number, label: string): bigint {
  const raw = String(value).trim();
  const match = raw.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) throw new Dgii606ValidationError([`${label}: monto inválido.`]);

  const whole = match[1]!;
  const fraction = match[2] ?? "";
  const kept = fraction.slice(0, decimals).padEnd(decimals, "0");
  let result = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(kept || "0");
  if (fraction.length > decimals && Number(fraction[decimals]) >= 5) result += 1n;
  return result;
}

function toDopCents(value: number | string, currency: "DOP" | "USD", rate: number | string, label: string): bigint {
  const amount = scaledInteger(value, 2, label);
  if (currency === "DOP") return amount;
  const rateMicros = scaledInteger(rate, 6, "Tasa de cambio");
  if (rateMicros <= 0n) throw new Dgii606ValidationError(["La tasa de cambio USD debe ser mayor que cero."]);
  return (amount * rateMicros + 500_000n) / 1_000_000n;
}

function money(cents: bigint, label: string): string {
  const value = cents.toString().padStart(3, "0");
  const rendered = `${value.slice(0, -2)}.${value.slice(-2)}`;
  if (rendered.length > 12) throw new Dgii606ValidationError([`${label}: excede los 12 caracteres permitidos por DGII.`]);
  return rendered;
}

function dateField(value: string, label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Dgii606ValidationError([`${label}: fecha inválida.`]);
  const [year, month, day] = value.split("-");
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Dgii606ValidationError([`${label}: fecha inválida.`]);
  }
  return `${year}${month}${day}`;
}

function validPeriod(period: string): boolean {
  if (!/^\d{6}$/.test(period)) return false;
  const month = Number(period.slice(4, 6));
  return month >= 1 && month <= 12;
}

export function isValidDgiiNcf(value: string): boolean {
  return /^B\d{10}$/.test(value) || /^E\d{12}$/.test(value) || /^[A-Z0-9]{19}$/.test(value);
}

function padCode(value: number): string {
  return String(value).padStart(2, "0");
}

function field(value: string): string {
  if (/[|\r\n]/.test(value)) throw new Dgii606ValidationError(["Un campo contiene separadores no permitidos para el TXT 606."]);
  return value;
}

function paymentSummary(payments: Dgii606Payment[], documentId: string, label: string, period: string, currency: "DOP" | "USD") {
  const monthPayments = payments.filter((payment) => payment.document_id === documentId && payment.paid_at.slice(0, 7).replace("-", "") === period);
  const withholdingPayments = monthPayments.filter((payment) => Number(payment.itbis_retained) > 0 || Number(payment.isr_retained) > 0);
  const paymentDates = [...new Set(monthPayments.map((payment) => payment.paid_at))];
  if (withholdingPayments.length > 0 && paymentDates.length > 1) {
    throw new Dgii606ValidationError([`${label}: tiene pagos en fechas distintas y al menos uno con retención del período ${period}; el 606 solo admite una fecha por registro.`]);
  }
  const isrTypes = [...new Set(withholdingPayments
    .filter((payment) => Number(payment.isr_retained) > 0)
    .map((payment) => payment.isr_retention_type)
    .filter((value): value is number => value !== null))];
  if (isrTypes.length > 1) {
    throw new Dgii606ValidationError([`${label}: tiene más de un tipo de retención ISR en el período ${period}.`]);
  }
  const paymentForms = [...new Set(monthPayments.map((payment) => payment.payment_form))];
  const latestPayment = [...monthPayments].sort((a, b) => a.paid_at.localeCompare(b.paid_at)).at(-1);
  return {
    monthPayments,
    hasWithholding: withholdingPayments.length > 0,
    paymentDate: latestPayment ? dateField(latestPayment.paid_at, "Fecha pago") : "",
    paymentForm: paymentForms.length > 1 ? 7 : (paymentForms[0] ?? null),
    isrRetentionType: isrTypes[0] ?? null,
    itbisRetained: withholdingPayments.reduce((sum, payment) => sum + toDopCents(payment.itbis_retained, currency, payment.exchange_rate, "ITBIS retenido"), 0n),
    isrRetained: withholdingPayments.reduce((sum, payment) => sum + toDopCents(payment.isr_retained, currency, payment.exchange_rate, "ISR retenido"), 0n)
  };
}

export function buildDgii606Text(input: {
  issuerDocument: string;
  period: string;
  documents: Dgii606Document[];
  payments: Dgii606Payment[];
}): string {
  return buildDgii606Report(input).text;
}

/**
 * Arma el TXT 606. Reúne los errores de todos los documentos en vez de detenerse en el primero.
 * `excludedDocumentIds` solo deja fuera documentos que de verdad tienen errores: si ya no los
 * tienen, vuelven a entrar al archivo. Los documentos excluidos se devuelven para informarlos.
 */
export function buildDgii606Report(input: {
  issuerDocument: string;
  period: string;
  documents: Dgii606Document[];
  payments: Dgii606Payment[];
  excludedDocumentIds?: ReadonlySet<string>;
}): { text: string; excluded: Dgii606DocumentIssue[] } {
  if (!validPeriod(input.period)) throw new Dgii606ValidationError(["El período debe tener formato AAAAMM válido."]);
  const issuerDocument = input.issuerDocument.replace(/\D/g, "");
  if (![9, 11].includes(issuerDocument.length)) throw new Dgii606ValidationError(["Configura un RNC de 9 dígitos o cédula de 11 dígitos para el emisor."]);
  const issuerKind = issuerDocument.length === 9 ? "rnc" : "cedula";
  if (!validateDocument(issuerDocument, issuerKind).verified) {
    throw new Dgii606ValidationError([`El documento del emisor inválido: no supera la validación DGII (RNC/cédula).`]);
  }

  const rows: string[] = [];
  const documents = [...input.documents].sort((a, b) => a.issue_date.localeCompare(b.issue_date) || a.ncf.localeCompare(b.ncf));
  const buildRow = (document: Dgii606Document): string | null => {
    const issuedThisPeriod = document.issue_date.slice(0, 7).replace("-", "") === input.period;
    const payment = paymentSummary(input.payments, document.id, document.ncf, input.period, document.currency);
    if (!issuedThisPeriod && !payment.hasWithholding) return null;

    const issues: string[] = [];
    if (!document.source_file_path && !document.ncf.startsWith("B17")) issues.push(`${document.ncf}: adjunta la factura soporte antes de exportar.`);
    if (!isValidDgiiNcf(document.ncf)) issues.push(`${document.ncf}: NCF inválido.`);
    if (document.modified_ncf && !isValidDgiiNcf(document.modified_ncf)) issues.push(`${document.ncf}: el NCF modificado es inválido.`);
    // Toda nota (crédito o débito) debe decir qué comprobante modifica; la nota de crédito va con importes positivos y la DGII la resta.
    if (supplierDocumentKind(document.ncf) !== "invoice" && !document.modified_ncf) issues.push(`${document.ncf}: la nota requiere el NCF de la factura que modifica.`);
    if (document.ncf.startsWith("E") && document.ecf_status !== "accepted") issues.push(`${document.ncf}: verifica en DGII que el e-CF esté aceptado y actualiza su estado con el botón «Estado e-CF» de la lista.`);
    if (!document.ncf.startsWith("B17") && (!document.supplier_document || ![1, 2].includes(document.supplier_document_type ?? 0))) {
      issues.push(`${document.ncf}: falta tipo o número de RNC/cédula del proveedor.`);
    }
    if (!Number.isInteger(document.expense_type) || document.expense_type < 1 || document.expense_type > 11) issues.push(`${document.ncf}: clasificación de gasto inválida.`);
    if (document.currency === "USD" && Number(document.exchange_rate) <= 0) issues.push(`${document.ncf}: falta una tasa de cambio válida.`);
    if (issues.length) throw new Dgii606ValidationError(issues);

    const b17 = document.ncf.startsWith("B17");
    const docType = b17 ? (issuerDocument.length === 9 ? 1 : 2) : document.supplier_document_type!;
    const supplierDocument = b17 ? issuerDocument : document.supplier_document!.replace(/\D/g, "");
    const expectedLength = docType === 1 ? 9 : 11;
    if (supplierDocument.length !== expectedLength) throw new Dgii606ValidationError([`${document.ncf}: el documento del proveedor no coincide con el tipo seleccionado.`]);
    const supplierKind = docType === 1 ? "rnc" : "cedula";
    if (!validateDocument(supplierDocument, supplierKind).verified) {
      throw new Dgii606ValidationError([`${document.ncf}: el documento del proveedor inválido: no supera la validación DGII (RNC/cédula).`]);
    }

    const services = toDopCents(document.amount_services, document.currency, document.exchange_rate, "Monto facturado en servicios");
    const goods = toDopCents(document.amount_goods, document.currency, document.exchange_rate, "Monto facturado en bienes");
    const itbis = toDopCents(document.itbis_facturado, document.currency, document.exchange_rate, "ITBIS facturado");
    const invoiceItbis = issuedThisPeriod ? toDopCents(document.invoice_itbis_retained ?? 0, document.currency, document.exchange_rate, "ITBIS retenido al registrar") : 0n;
    const invoiceIsr = issuedThisPeriod ? toDopCents(document.invoice_isr_retained ?? 0, document.currency, document.exchange_rate, "ISR retenido al registrar") : 0n;
    const invoiceRetentionDate = invoiceItbis > 0n || invoiceIsr > 0n ? dateField(document.issue_date, "Fecha retención") : "";
    if (invoiceRetentionDate && payment.hasWithholding && invoiceRetentionDate !== payment.paymentDate) {
      throw new Dgii606ValidationError([`${document.ncf}: el 606 no admite dos fechas de retención para un comprobante en el mismo período.`]);
    }
    const paymentDate = invoiceRetentionDate || payment.paymentDate;
    const itbisRetained = b17 ? 0n : payment.itbisRetained + invoiceItbis;
    const proportionality = b17 ? 0n : toDopCents(document.itbis_proportionality, document.currency, document.exchange_rate, "ITBIS sujeto a proporcionalidad");
    const toCost = b17 ? 0n : toDopCents(document.itbis_to_cost, document.currency, document.exchange_rate, "ITBIS llevado al costo");
    const advance = itbis - toCost;
    if (advance < 0n || proportionality > itbis) throw new Dgii606ValidationError([`${document.ncf}: desglose de ITBIS inconsistente.`]);
    const invoiceIsrType = invoiceIsr > 0n ? document.invoice_isr_retention_type : null;
    if (invoiceIsrType && payment.isrRetentionType && invoiceIsrType !== payment.isrRetentionType) {
      throw new Dgii606ValidationError([`${document.ncf}: el 606 no admite dos tipos de retención ISR en el mismo período.`]);
    }
    const isrType = invoiceIsrType ?? payment.isrRetentionType;
    const retentionType = b17 || isrType === null ? "" : padCode(isrType);
    const isrRetained = b17 ? 0n : payment.isrRetained + invoiceIsr;
    if (isrRetained > 0n && !retentionType) throw new Dgii606ValidationError([`${document.ncf}: la retención ISR requiere su tipo.`]);
    if ((itbisRetained > 0n || isrRetained > 0n) && !paymentDate) throw new Dgii606ValidationError([`${document.ncf}: las retenciones requieren fecha de pago.`]);

    const values = [
      supplierDocument,
      String(docType),
      padCode(document.expense_type),
      document.ncf,
      document.modified_ncf ?? "",
      dateField(document.issue_date, "Fecha comprobante"),
      paymentDate,
      money(services, "Monto facturado en servicios"),
      money(goods, "Monto facturado en bienes"),
      money(services + goods, "Total monto facturado"),
      money(itbis, "ITBIS facturado"),
      money(itbisRetained, "ITBIS retenido"),
      money(proportionality, "ITBIS proporcionalidad"),
      money(toCost, "ITBIS llevado al costo"),
      money(advance, "ITBIS por adelantar"),
      money(b17 ? 0n : toDopCents(document.itbis_perceived, document.currency, document.exchange_rate, "ITBIS percibido en compras"), "ITBIS percibido en compras"),
      retentionType,
      money(isrRetained, "Monto retención renta"),
      money(b17 ? 0n : toDopCents(document.isr_perceived, document.currency, document.exchange_rate, "ISR percibido en compras"), "ISR percibido en compras"),
      money(b17 ? 0n : toDopCents(document.isc, document.currency, document.exchange_rate, "ISC"), "ISC"),
      money(b17 ? 0n : toDopCents(document.other_taxes, document.currency, document.exchange_rate, "Otros impuestos"), "Otros impuestos"),
      money(b17 ? 0n : toDopCents(document.legal_tip, document.currency, document.exchange_rate, "Propina legal"), "Propina legal"),
      padCode(payment.paymentForm ?? document.default_payment_form)
    ].map((value) => field(value));
    return values.join("|");
  };

  const failures: Dgii606DocumentIssue[] = [];
  const excluded: Dgii606DocumentIssue[] = [];
  for (const document of documents) {
    try {
      const row = buildRow(document);
      if (row !== null) rows.push(row);
    } catch (error) {
      if (!(error instanceof Dgii606ValidationError)) throw error;
      const failure = { document_id: document.id, ncf: document.ncf, issues: error.issues };
      if (input.excludedDocumentIds?.has(document.id)) excluded.push(failure);
      else failures.push(failure);
    }
  }
  if (failures.length) throw new Dgii606ValidationError(failures.flatMap((failure) => failure.issues), failures);

  if (!rows.length) throw new Dgii606ValidationError([`No hay operaciones 606 para ${input.period}. Si el período es informativo, preséntalo en cero desde la OFV.`]);
  if (rows.length > 10_000) throw new Dgii606ValidationError(["El 606 admite hasta 10,000 registros por archivo."]);
  return { text: [`606|${issuerDocument}|${input.period}|${rows.length}`, ...rows].join("\r\n") + "\r\n", excluded };
}

/**
 * Resumen del TXT 606 para la vista previa: registros, monto facturado e ITBIS en DOP.
 * El 606 lleva las notas de crédito con importes positivos y la DGII las resta; aquí también se restan,
 * para que el total de la vista previa sea el neto del período.
 */
export function summarizeDgii606Text(text: string): { records: number; totalAmount: number; itbis: number } {
  const rows = text.trimEnd().split(/\r?\n/).slice(1).map((row) => row.split("|"));
  let totalCents = 0;
  let itbisCents = 0;
  for (const row of rows) {
    const sign = supplierDocumentKind(row[3] ?? "") === "credit_note" ? -1 : 1;
    totalCents += sign * Math.round(Number(row[9] ?? 0) * 100);
    itbisCents += sign * Math.round(Number(row[10] ?? 0) * 100);
  }
  return { records: rows.length, totalAmount: totalCents / 100, itbis: itbisCents / 100 };
}

export type Dgii606TypeSummary = { type: string; count: number; totalAmount: number; itbis: number };

/** Emisor y NCF de las filas del TXT 606 (primera y cuarta columnas), en el orden del archivo. */
export function dgii606NcfRows(text: string): Array<{ issuer: string; ncf: string }> {
  return text.trimEnd().split(/\r?\n/).slice(1)
    .map((row) => {
      const columns = row.split("|");
      return { issuer: columns[0] ?? "", ncf: columns[3] ?? "" };
    })
    .filter((row) => row.ncf !== "");
}

/**
 * Cantidad, monto facturado e ITBIS en DOP del TXT 606 por tipo de comprobante (prefijo de 3 caracteres: B01, B11, E31…).
 * Mismo criterio que `summarizeDgii606Text`: las notas de crédito (B04/E34) restan, así que la suma de los tipos
 * coincide con el total de la vista previa.
 */
export function summarizeDgii606ByType(text: string): Dgii606TypeSummary[] {
  const rows = text.trimEnd().split(/\r?\n/).slice(1).map((row) => row.split("|"));
  const byType = new Map<string, { count: number; totalCents: number; itbisCents: number }>();
  for (const row of rows) {
    const ncf = row[3] ?? "";
    const type = ncf.slice(0, 3).toUpperCase();
    const sign = supplierDocumentKind(ncf) === "credit_note" ? -1 : 1;
    const entry = byType.get(type) ?? { count: 0, totalCents: 0, itbisCents: 0 };
    entry.count += 1;
    entry.totalCents += sign * Math.round(Number(row[9] ?? 0) * 100);
    entry.itbisCents += sign * Math.round(Number(row[10] ?? 0) * 100);
    byType.set(type, entry);
  }
  return [...byType.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, entry]) => ({ type, count: entry.count, totalAmount: entry.totalCents / 100, itbis: entry.itbisCents / 100 }));
}
