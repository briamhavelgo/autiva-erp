/**
 * Cifras de la operación de una venta para los documentos legales (contrato, cuadre) y su
 * conciliación. Cálculo puro en centavos.
 *
 *   total comercial  = precio de venta + cargos cobrables
 *   total comercial  = cuota inicial + permuta + financiamiento (tramos, o monto financiado si no hay tramos)
 *
 * Los gastos de cierre van aparte: no suman al total comercial ni al financiamiento del tramo
 * (el principal del tramo ya los excluye), así que no entran en esta fórmula.
 */

export interface OrderFiguresInput {
  salePrice: number;
  /** Suma de los cargos cobrables (placa, marbete, CO2 cuando se cobran). */
  chargeableFees: number;
  /** Total guardado en la orden; si falta o es cero se usa precio + cargos cobrables. */
  storedTotal: number | null | undefined;
  downPayment: number;
  /** Principal de cada tramo de financiamiento; vacío en órdenes anteriores a los tramos. */
  legPrincipals: number[];
  /** Monto financiado guardado en la orden; solo se usa cuando no hay tramos. */
  financedAmount: number;
  /** Valor aplicado de la permuta en la moneda de la venta. */
  tradeInAmount: number;
}

export interface OrderFigures {
  total: number;
  downPayment: number;
  tradeIn: number;
  financed: number;
  /** Cuota inicial + permuta + financiamiento. */
  settled: number;
  /** total − settled: positivo si falta cubrir importe, negativo si sobra. */
  difference: number;
  reconciled: boolean;
  /** Mensaje para el usuario cuando no cuadra; null si cuadra. */
  problem: string | null;
}

export function contractDraftLabel(status: string): string | null {
  return status === "draft" ? "BORRADOR" : null;
}

/**
 * Cargos cobrables de la orden. Las órdenes con filas en `sale_order_fees` usan su total cobrable;
 * las anteriores a esa tabla guardan placa, marbete y CO2 en columnas de la propia orden.
 */
export function chargeableFeesTotal(
  fees: { chargeableCount: number; chargeableTotal: number },
  legacy: { placa?: number | null; marbete?: number | null; co2?: number | null }
): number {
  if (fees.chargeableCount > 0) return fees.chargeableTotal;
  return amount(cents(legacy.placa) + cents(legacy.marbete) + cents(legacy.co2));
}

const cents = (value: number | null | undefined): number => Math.round(Number(value ?? 0) * 100);
const amount = (valueInCents: number): number => valueInCents / 100;

export function computeOrderFigures(input: OrderFiguresInput): OrderFigures {
  const commercialCents = cents(input.salePrice) + cents(input.chargeableFees);
  const storedCents = cents(input.storedTotal);
  const totalCents = storedCents > 0 ? storedCents : commercialCents;

  const downCents = cents(input.downPayment);
  const tradeInCents = cents(input.tradeInAmount);
  const financedCents = input.legPrincipals.length > 0
    ? input.legPrincipals.reduce((sum, principal) => sum + cents(principal), 0)
    : cents(input.financedAmount);
  const settledCents = downCents + tradeInCents + financedCents;
  const differenceCents = totalCents - settledCents;

  const problems: string[] = [];
  if (storedCents > 0 && storedCents !== commercialCents) {
    problems.push(`el total de la orden (${formatCents(storedCents)}) no es el precio más los cargos cobrables (${formatCents(commercialCents)})`);
  }
  if (differenceCents !== 0) {
    problems.push(
      differenceCents > 0
        ? `falta cubrir ${formatCents(differenceCents)} entre cuota inicial, permuta y financiamiento`
        : `cuota inicial, permuta y financiamiento exceden el total en ${formatCents(-differenceCents)}`
    );
  }

  return {
    total: amount(totalCents),
    downPayment: amount(downCents),
    tradeIn: amount(tradeInCents),
    financed: amount(financedCents),
    settled: amount(settledCents),
    difference: amount(differenceCents),
    reconciled: problems.length === 0,
    problem: problems.length === 0 ? null : `Los importes de la orden no cuadran: ${problems.join("; ")}.`
  };
}

function formatCents(valueInCents: number): string {
  return new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(valueInCents / 100);
}
