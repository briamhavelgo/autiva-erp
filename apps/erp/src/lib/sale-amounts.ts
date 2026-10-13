/** Total de una orden en DOP. `total` incluye tasas DGII; una orden en USD usa la tasa guardada en la orden. */
export function saleTotalDop(order: { total: number; sale_currency: string; exchange_rate: number | null }): number | null {
  if (order.sale_currency !== "USD") return Number(order.total);
  if (!order.exchange_rate || order.exchange_rate <= 0) return null;
  return Number(order.total) * order.exchange_rate;
}
