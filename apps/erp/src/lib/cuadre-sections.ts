import { buildLegReceivablePayload, type StoredFinancingLeg } from "./financing-legs";

/**
 * Secciones del cuadre de operación que el modelo del negocio trae y el sistema no imprimía:
 * el bloque FACTURA y el calendario de pagos de los financiamientos adicionales. Cálculo puro, en centavos.
 */

export type CuadreLegInput = StoredFinancingLeg;
export interface CuadreChargeInput {
  leg_id: string;
  mode: string;
  interest_on_charge: boolean;
  total_amount: number | string;
}

export interface InvoiceBlockLine {
  label: string;
  amount: number;
  /** Línea de desglose del avance a compra. */
  indent?: boolean;
}

export interface InvoiceBlock {
  /** Entidad cuyo financiamiento se factura (el tramo principal). */
  financierLabel: string;
  lines: InvoiceBlockLine[];
  /** Avance a compra + financiamiento; debe igualar el total comercial. */
  invoiceTotal: number;
  reconciled: boolean;
}

const cents = (value: number | string | null | undefined): number => Math.round(Number(value ?? 0) * 100);
const amount = (valueInCents: number): number => valueInCents / 100;

function principalLegOf<T extends Pick<StoredFinancingLeg, "position" | "principal">>(
  legs: T[],
  total: number,
  downPayment: number,
  tradeIn: number
): T | null {
  const sorted = [...legs].sort((a, b) => a.position - b.position);
  const remainingCents = cents(total) - cents(downPayment) - cents(tradeIn);
  return sorted.find((candidate) => {
    const otherLegsCents = sorted
      .filter((leg) => leg !== candidate)
      .reduce((sum, leg) => sum + cents(leg.principal), 0);
    return Math.abs(cents(candidate.principal) - (remainingCents - otherLegsCents)) <= 1;
  }) ?? null;
}

/**
 * Bloque FACTURA del modelo del negocio:
 *   avance a compra     = total − financiamiento principal (cuota inicial + permuta + financiamientos adicionales)
 *   monto financiamiento = principal del tramo principal (el que recibe el remanente: el banco o la financiera de la factura)
 *   monto factura       = avance + financiamiento = total comercial
 * Sin tramos (ventas anteriores) el avance es la cuota inicial más la permuta y el financiamiento es el monto financiado.
 */
export function buildInvoiceBlock(input: {
  total: number;
  downPayment: number;
  tradeIn: number;
  legs: Array<Pick<StoredFinancingLeg, "position" | "creditor_kind" | "entity_name" | "principal">>;
  financedAmount: number;
}): InvoiceBlock {
  const totalCents = cents(input.total);
  const sorted = [...input.legs].sort((a, b) => a.position - b.position);
  const primary = principalLegOf(sorted, input.total, input.downPayment, input.tradeIn) ?? sorted[0] ?? null;
  const financingCents = primary ? cents(primary.principal) : cents(input.financedAmount);
  const advanceCents = totalCents - financingCents;

  const lines: InvoiceBlockLine[] = [{ label: "Avance a compra", amount: amount(advanceCents) }];
  const additional = sorted.filter((leg) => leg !== primary);
  // Cuando el avance incluye algo más que la cuota inicial se desglosa, como hace el cuadre del negocio.
  if (cents(input.tradeIn) > 0 || additional.length > 0) {
    lines.push({ label: "Cuota inicial", amount: amount(cents(input.downPayment)), indent: true });
    if (cents(input.tradeIn) > 0) lines.push({ label: "Permuta (vehículo recibido)", amount: input.tradeIn, indent: true });
    for (const leg of additional) {
      lines.push({ label: leg.creditor_kind === "dealer" ? "Financiamiento del dealer" : `Financiamiento adicional ${leg.entity_name}`, amount: Number(leg.principal), indent: true });
    }
  }
  lines.push({ label: "Monto financiamiento", amount: amount(financingCents) });
  lines.push({ label: "Monto factura", amount: amount(advanceCents + financingCents) });

  return {
    financierLabel: primary ? (primary.creditor_kind === "dealer" ? "dealer" : primary.entity_name) : "",
    lines,
    invoiceTotal: amount(advanceCents + financingCents),
    reconciled: advanceCents + financingCents === totalCents && advanceCents >= 0
  };
}

export interface PaymentCalendar {
  financierLabel: string;
  principal: number;
  rows: Array<{ number: number; dueDate: string; amount: number }>;
  total: number;
}

/**
 * Calendario de pagos de los financiamientos adicionales (todo tramo salvo el principal), con las mismas cuotas y la
 * misma regla de fechas (el mismo día de cada mes) que usa la emisión de la factura, pero contadas desde la fecha de la venta.
 */
export function buildPaymentCalendars(input: {
  legs: CuadreLegInput[];
  charges: CuadreChargeInput[];
  orderNo: string;
  saleDate: string;
  total: number;
  downPayment: number;
  tradeIn: number;
}): PaymentCalendar[] {
  const sorted = [...input.legs].sort((a, b) => a.position - b.position);
  const principal = principalLegOf(sorted, input.total, input.downPayment, input.tradeIn);
  const start = new Date(`${input.saleDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return [];

  const calendars: PaymentCalendar[] = [];
  for (const leg of sorted.filter((candidate) => candidate !== principal || sorted.length === 1)) {
    const payload = buildLegReceivablePayload(leg, input.orderNo, start, input.charges.filter((charge) => charge.leg_id === leg.id));
    if (!payload) continue;
    const rows = payload.amortizations.map((installment, index) => ({ number: index + 1, dueDate: installment.due_date, amount: installment.amount }));
    calendars.push({
      financierLabel: leg.creditor_kind === "dealer" ? "Dealer" : leg.entity_name,
      principal: payload.principal,
      rows,
      total: amount(rows.reduce((sum, row) => sum + cents(row.amount), 0))
    });
  }
  return calendars;
}
