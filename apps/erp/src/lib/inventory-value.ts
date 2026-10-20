export type InventoryCurrency = "DOP" | "USD";

export function inventoryValueByCurrency(
  rows: ReadonlyArray<{ list_price: number | null; list_currency: string | null }>
): Record<InventoryCurrency, number> {
  const totals: Record<InventoryCurrency, number> = { DOP: 0, USD: 0 };
  for (const row of rows) {
    const currency: InventoryCurrency = row.list_currency === "USD" ? "USD" : "DOP";
    totals[currency] += Number(row.list_price ?? 0);
  }
  return totals;
}
