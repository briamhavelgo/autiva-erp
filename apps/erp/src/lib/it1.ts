/** Totales estimados del IT-1; puro para poder probarlo y reusarlo. */

export interface It1Input {
  itbisVentas: number;
  itbisComprasFacturado: number;
  itbisLlevadoAlCosto: number;
  itbisProporcionalidad: number;
  itbisPercibido: number;
  itbisRetenidoPorTerceros: number;
  saldoAnterior?: number;
}

export interface It1Totals {
  itbisAdelantar: number;
  itbisAPagar: number;
  saldoAFavor: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

export class It1ExchangeRateError extends Error {
  constructor(public readonly sourceLabel: string) {
    super(`${sourceLabel}: falta una tasa de cambio USD válida.`);
    this.name = "It1ExchangeRateError";
  }
}

export class TaxReportDataError extends Error {
  constructor(public readonly sourceLabel: string, reason: string) {
    super(`${sourceLabel}: ${reason}`);
    this.name = "TaxReportDataError";
  }
}

export function convertTaxAmountToDop(
  amount: number,
  currency: string,
  exchangeRate: number | null,
  sourceLabel: string
): number {
  if (!Number.isFinite(amount)) throw new TaxReportDataError(sourceLabel, "el monto no es válido.");
  if (currency === "DOP") return round(amount);
  if (currency !== "USD") throw new TaxReportDataError(sourceLabel, `la moneda ${currency || "vacía"} no está soportada.`);
  if (!exchangeRate || !Number.isFinite(exchangeRate) || exchangeRate <= 0) throw new It1ExchangeRateError(sourceLabel);
  return round(amount * exchangeRate);
}

export type Ir17Retention = {
  readonly paymentId: string | null;
  readonly currency: string;
  readonly exchangeRate: number | null;
  readonly isrRetentionType: number | null;
  readonly isrRetained: number;
};

export function buildIr17RetentionSummary(input: {
  readonly supplierPayments: readonly Ir17Retention[];
  readonly foreignPayments: readonly Ir17Retention[];
}): { readonly total: number; readonly byType: Array<{ tipo: number; count: number; total: number }> } {
  const supplierPaymentIds = new Set(
    input.supplierPayments.map((payment) => payment.paymentId).filter((paymentId): paymentId is string => Boolean(paymentId))
  );
  const retentions = [
    ...input.supplierPayments,
    ...input.foreignPayments.filter((payment) => !payment.paymentId || !supplierPaymentIds.has(payment.paymentId))
  ];
  const byType = new Map<number, { tipo: number; count: number; total: number }>();
  let total = 0;
  for (const retention of retentions) {
    if (!Number.isFinite(retention.isrRetained) || retention.isrRetained < 0) {
      throw new TaxReportDataError("IR-17", "el importe retenido no es válido.");
    }
    if (retention.isrRetentionType !== null && (!Number.isInteger(retention.isrRetentionType) || retention.isrRetentionType < 1 || retention.isrRetentionType > 9)) {
      throw new TaxReportDataError("IR-17", "el tipo de retención debe estar entre 1 y 9.");
    }
    if (retention.isrRetained > 0 && retention.isrRetentionType === null) {
      throw new TaxReportDataError("IR-17", "una retención requiere su tipo (1-9).");
    }
    if (retention.isrRetained === 0) continue;
    const retentionType = retention.isrRetentionType;
    if (retentionType === null) continue;
    const amountDop = convertTaxAmountToDop(
      retention.isrRetained,
      retention.currency,
      retention.exchangeRate,
      `Retención ISR tipo ${retentionType}`
    );
    const entry = byType.get(retentionType) ?? { tipo: retentionType, count: 0, total: 0 };
    entry.count += 1;
    entry.total = round(entry.total + amountDop);
    byType.set(retentionType, entry);
    total = round(total + amountDop);
  }
  return { total, byType: [...byType.values()].sort((left, right) => left.tipo - right.tipo) };
}

export type SalesInvoiceItbis = {
  readonly id: string;
  readonly itbis: number;
  readonly currency: string;
  readonly exchangeRate: number | null;
};

export type SalesAdjustmentItbis = {
  readonly id: string;
  readonly ecfType: "E33" | "E34";
  readonly itbis: number;
  readonly currency: string;
  readonly exchangeRate: number | null;
};

/**
 * ITBIS de ventas del IT-1 en DOP: facturas emitidas menos las que la DGII rechazó,
 * más las notas de débito (E33) y menos las notas de crédito (E34) aceptadas del período.
 */
export function computeSalesItbis(input: {
  readonly invoices: readonly SalesInvoiceItbis[];
  readonly rejectedInvoiceIds: ReadonlySet<string>;
  readonly adjustments: readonly SalesAdjustmentItbis[];
}): number {
  let total = 0;
  for (const invoice of input.invoices) {
    if (input.rejectedInvoiceIds.has(invoice.id)) continue;
    total = round(total + convertTaxAmountToDop(invoice.itbis, invoice.currency, invoice.exchangeRate, `Factura ${invoice.id}`));
  }
  for (const adjustment of input.adjustments) {
    const amount = convertTaxAmountToDop(adjustment.itbis, adjustment.currency, adjustment.exchangeRate, `Nota ${adjustment.ecfType} ${adjustment.id}`);
    total = round(adjustment.ecfType === "E34" ? total - amount : total + amount);
  }
  return total;
}

export type PurchaseDocumentItbis = {
  readonly id: string;
  /** Clasificación del documento del proveedor: la nota de crédito (B04, E34) resta; factura y nota de débito suman. */
  readonly documentKind: string;
  readonly currency: string;
  readonly exchangeRate: number | null;
  readonly itbisFacturado: number;
  readonly itbisToCost: number;
  readonly itbisProportionality: number;
  readonly itbisPerceived: number;
};

export type PurchaseItbisTotals = {
  readonly facturado: number;
  readonly llevadoAlCosto: number;
  readonly proporcionalidad: number;
  readonly percibido: number;
};

/**
 * ITBIS de compras del IT-1 en DOP: facturas y notas de débito suman; las notas de crédito del proveedor restan
 * en el período de su fecha de emisión, con el mismo desglose (llevado al costo, proporcionalidad, percibido).
 */
export function computePurchaseItbis(documents: readonly PurchaseDocumentItbis[]): PurchaseItbisTotals {
  const totals = { facturado: 0, llevadoAlCosto: 0, proporcionalidad: 0, percibido: 0 };
  for (const document of documents) {
    const label = `Compra ${document.id}`;
    const sign = document.documentKind === "credit_note" ? -1 : 1;
    const toDop = (amount: number) => sign * convertTaxAmountToDop(amount, document.currency, document.exchangeRate, label);
    totals.facturado = round(totals.facturado + toDop(document.itbisFacturado));
    totals.llevadoAlCosto = round(totals.llevadoAlCosto + toDop(document.itbisToCost));
    totals.proporcionalidad = round(totals.proporcionalidad + toDop(document.itbisProportionality));
    totals.percibido = round(totals.percibido + toDop(document.itbisPerceived));
  }
  return totals;
}

/** ITBIS adelantar (crédito de compras) y estimado a pagar; el retenido por clientes es crédito. */
export function computeIt1Totals(input: It1Input): It1Totals {
  const itbisAdelantar = round(input.itbisComprasFacturado - input.itbisLlevadoAlCosto - input.itbisProporcionalidad);
  const liquidacion = round(
    input.itbisVentas - itbisAdelantar + input.itbisPercibido - input.itbisRetenidoPorTerceros - (input.saldoAnterior ?? 0)
  );
  return {
    itbisAdelantar,
    itbisAPagar: Math.max(0, liquidacion),
    saldoAFavor: Math.max(0, -liquidacion)
  };
}
