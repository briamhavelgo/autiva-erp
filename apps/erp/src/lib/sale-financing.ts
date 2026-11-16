/**
 * Reparto del financiamiento de una venta entre la institución financiera y el
 * dealer, considerando un vehículo recibido en permuta como parte de pago.
 * Puro: el formulario y la Server Action usan el mismo cálculo.
 *
 * La factura no cambia: `inicial + permuta + banco + dealer = total`. La porción
 * del banco es el remanente después de la inicial en dinero, la permuta y el
 * financiamiento directo.
 */

export interface FinancingSplitInput {
  total: number;
  downPayment: number;
  tradeInAmount?: number;
  dealerAmount: number;
  saleType: "cash" | "financed";
}

export interface FinancingSplit {
  tradeInAmount: number;
  bankAmount: number;
  dealerAmount: number;
  financedAmount: number;
  difference: number;
  error?: string;
}

export interface FinancingPortion {
  principal: number;
  payment: number;
  interest: number;
  total: number;
  months: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

export function splitSaleFinancing(input: FinancingSplitInput): FinancingSplit {
  const total = Math.max(0, round2(input.total));
  const tradeInAmount = Math.max(0, round2(input.tradeInAmount ?? 0));
  const downPayment = Math.max(0, round2(input.downPayment));
  const dealerAmount = Math.max(0, round2(input.dealerAmount));

  if (tradeInAmount - total > 0.005) {
    const activeDealer = input.saleType === "cash" ? 0 : dealerAmount;
    return {
      tradeInAmount,
      bankAmount: 0,
      dealerAmount: activeDealer,
      financedAmount: activeDealer,
      difference: round2(total - downPayment - tradeInAmount - activeDealer),
      error: "El valor de la permuta no puede superar el total de la venta."
    };
  }

  if (input.saleType === "cash") {
    const difference = round2(total - downPayment - tradeInAmount);
    if (difference < -0.005) {
      return {
        tradeInAmount,
        bankAmount: 0,
        dealerAmount: 0,
        financedAmount: 0,
        difference,
        error: "El cobro en dinero más la permuta supera el total de la venta."
      };
    }
    if (tradeInAmount > 0 && difference > 0.005) {
      return {
        tradeInAmount,
        bankAmount: 0,
        dealerAmount: 0,
        financedAmount: 0,
        difference,
        error: "El cobro en dinero más la permuta debe cubrir el total de la venta al contado."
      };
    }
    return { tradeInAmount, bankAmount: 0, dealerAmount: 0, financedAmount: 0, difference };
  }

  const bankAmount = round2(total - downPayment - tradeInAmount - dealerAmount);

  if (bankAmount < -0.01) {
    return {
      tradeInAmount,
      bankAmount: 0,
      dealerAmount,
      financedAmount: dealerAmount,
      difference: bankAmount,
      error: tradeInAmount > 0
        ? "La cuota inicial, la permuta y el financiamiento del dealer superan el total de la venta."
        : "La cuota inicial más el financiamiento del dealer supera el total de la venta."
    };
  }

  const normalizedBank = Math.max(0, bankAmount);
  const financedAmount = round2(normalizedBank + dealerAmount);
  return {
    tradeInAmount,
    bankAmount: normalizedBank,
    dealerAmount,
    financedAmount,
    difference: round2(total - downPayment - tradeInAmount - financedAmount)
  };
}

export function annuityPayment(principal: number, annualRatePct: number, months: number): number {
  if (months <= 0 || principal <= 0) return 0;
  const rate = annualRatePct / 100 / 12;
  if (rate === 0) return round2(principal / months);
  return round2((principal * rate) / (1 - Math.pow(1 + rate, -months)));
}

export function financingInstitutionForPortion(bankAmount: number, dealerAmount: number, institution?: string | null): string | null {
  if (bankAmount <= 0 && dealerAmount > 0) return "Financiamiento propio del concesionario";
  return institution?.trim() || null;
}

export function buildFinancingPortion(principal: number, annualRatePct: number, months: number): FinancingPortion {
  if (months <= 0 || principal <= 0) {
    return { principal: 0, payment: 0, interest: 0, total: 0, months: 0 };
  }
  const payment = annuityPayment(principal, annualRatePct, months);
  const total = annualRatePct === 0 ? round2(principal) : round2(payment * months);
  return {
    principal: round2(principal),
    payment,
    interest: round2(total - principal),
    total,
    months
  };
}

/** Cuotas redondeadas a centavos; la última absorbe el residuo para cuadrar el total. */
export function buildAmortizationSchedule(portion: FinancingPortion): number[] {
  if (portion.months <= 0) return [];
  const regularPayment = round2(portion.payment);
  const payments = Array.from({ length: portion.months - 1 }, () => regularPayment);
  const scheduledBeforeLastCents = payments.reduce((sum, amount) => sum + Math.round(amount * 100), 0);
  const lastPaymentCents = Math.round(portion.total * 100) - scheduledBeforeLastCents;
  return [...payments, lastPaymentCents / 100];
}
