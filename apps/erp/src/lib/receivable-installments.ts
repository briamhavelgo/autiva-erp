export type InstallmentSettlement = "adjusted" | "paid" | "collectible" | "unavailable";

export function installmentSettlement(status: string, remaining: number): InstallmentSettlement {
  if (status === "adjusted") return "adjusted";
  if (status === "paid") return "paid";
  if ((status === "pending" || status === "overdue") && Number.isFinite(remaining) && remaining > 0) {
    return "collectible";
  }
  return "unavailable";
}
