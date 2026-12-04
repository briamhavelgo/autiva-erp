export function receiptCashLimit(remaining: number, itbisRetained: number): number {
  if (!Number.isFinite(remaining) || !Number.isFinite(itbisRetained)) return 0;
  return Math.max(0, Math.round(remaining * 100) - Math.max(0, Math.round(itbisRetained * 100))) / 100;
}

export function receiptAmountSuggestion(remaining: number, itbisRetained: number, currentAmount: string, edited: boolean): string {
  return edited ? currentAmount : receiptCashLimit(remaining, itbisRetained).toFixed(2);
}
