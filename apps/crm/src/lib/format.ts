export function fmtMoney(amount: number | null | undefined, currency?: string | null): string {
  if (amount == null) return "-";
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    maximumFractionDigits: 0
  }).format(amount);
}
