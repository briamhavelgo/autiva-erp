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

/**
 * Valor del inventario propio: excluye las unidades de terceros. Una unidad con
 * consignación vigente puede estar `reserved` por una orden abierta y aun así no es
 * del dealer, por lo que su precio no se suma al inventario propio.
 */
export function ownInventoryValueByCurrency(
  rows: ReadonlyArray<{ id?: string; list_price: number | null; list_currency: string | null }>,
  consignedVehicleIds: ReadonlySet<string>
): Record<InventoryCurrency, number> {
  return inventoryValueByCurrency(rows.filter((row) => row.id === undefined || !consignedVehicleIds.has(row.id)));
}
