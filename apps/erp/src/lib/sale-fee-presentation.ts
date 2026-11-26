export type SaleFeeMode = "additional" | "informational" | "included" | "legacy";
export type SaleFeeConcept = "placa" | "marbete" | "co2";

export interface SaleOrderFeeInput {
  concept: SaleFeeConcept | string;
  amount: number | string;
  base_amount: number | string;
  currency: string;
  mode: SaleFeeMode | string;
}

export interface PresentedSaleFee {
  concept: string;
  amount: number;
  baseAmount: number;
  currency: string;
  mode: SaleFeeMode;
  modeLabel: "Cobrable" | "Informativo" | "Incluido" | "Legacy pendiente";
}

const MODE_LABELS: Record<SaleFeeMode, PresentedSaleFee["modeLabel"]> = {
  additional: "Cobrable",
  informational: "Informativo",
  included: "Incluido",
  legacy: "Legacy pendiente"
};

export function groupSaleOrderFees(fees: SaleOrderFeeInput[]): {
  chargeable: PresentedSaleFee[];
  nonChargeable: PresentedSaleFee[];
  legacyPending: PresentedSaleFee[];
  chargeableTotal: number;
} {
  const presented = fees.map((fee) => {
    const amount = Number(fee.amount);
    const baseAmount = Number(fee.base_amount);
    if (!Number.isFinite(amount) || amount < 0 || !Number.isFinite(baseAmount) || baseAmount < 0) throw new Error("Importe de cargo inválido");
    const mode = fee.mode === "additional" || fee.mode === "included" || fee.mode === "legacy" ? fee.mode : "informational";
    return { concept: fee.concept, amount, baseAmount, currency: fee.currency, mode, modeLabel: MODE_LABELS[mode] } satisfies PresentedSaleFee;
  });

  const chargeable = presented.filter((fee) => fee.mode === "additional");
  const legacyPending = presented.filter((fee) => fee.mode === "legacy");
  return {
    chargeable,
    nonChargeable: presented.filter((fee) => fee.mode === "informational" || fee.mode === "included"),
    legacyPending,
    chargeableTotal: Math.round(chargeable.reduce((sum, fee) => sum + fee.baseAmount, 0) * 100) / 100
  };
}
