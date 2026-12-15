export const BANK_CHARGE_TYPES = ["tax_015", "bank_fee", "other_charge"] as const;

export type BankChargeType = (typeof BANK_CHARGE_TYPES)[number];

export const BANK_CHARGE_TYPE_LABELS: Record<BankChargeType, string> = {
  tax_015: "Impuesto 0.15 %",
  bank_fee: "Comisión bancaria",
  other_charge: "Otro cargo",
};

export function isBankChargeType(value: string | null | undefined): value is BankChargeType {
  return BANK_CHARGE_TYPES.includes(value as BankChargeType);
}

export function bankChargeTypeLabel(value: string | null | undefined): string {
  if (!value) return "Sin clasificar";
  return BANK_CHARGE_TYPE_LABELS[value as BankChargeType] ?? value;
}

export function calculateSuggestedBankTax015(amount: number): number {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  return Math.round(amount * 0.0015 * 100) / 100;
}
