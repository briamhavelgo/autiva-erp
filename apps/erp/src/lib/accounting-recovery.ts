export interface AccountingRecoveryResult {
  failed_at_start: number;
  attempted: number;
  recovered: number;
  still_failed: number;
  not_attempted_limit: number;
  skipped_concurrent: number;
  batch_limit: number;
}

export function isAccountingRecoveryResult(value: unknown): value is AccountingRecoveryResult {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.values(value).every((count) => typeof count === "number" && Number.isInteger(count) && count >= 0)
    && ["failed_at_start", "attempted", "recovered", "still_failed", "not_attempted_limit", "skipped_concurrent", "batch_limit"]
      .every((key) => key in value);
}

/**
 * Texto del botón «Reintentar fallidos»: dice cuántos eventos procesará esta pulsación. El lote procesa
 * hasta `limit` por vez; si hay más, el texto avisa que hay que volver a pulsarlo.
 */
export function retryFailedEventsLabel(failed: number, limit = 25): string {
  if (failed <= 1) return "Reintentar el evento fallido";
  if (failed <= limit) return `Reintentar los ${failed} eventos fallidos`;
  return `Reintentar ${limit} de ${failed} eventos fallidos`;
}

export function formatRecoveryResult(result: AccountingRecoveryResult): string {
  if (result.skipped_concurrent > 0) {
    return `Se intentaron ${result.attempted} eventos y se recuperaron ${result.recovered}; ${result.skipped_concurrent} quedaron omitidos por otro procesamiento. Quedan ${result.still_failed} fallidos.${result.not_attempted_limit > 0 ? ` Hay ${result.not_attempted_limit} sin intentar por el límite; ejecuta otro lote para continuar.` : ""}`;
  }
  if (result.not_attempted_limit > 0) {
    return `Se procesaron ${result.attempted} de ${result.failed_at_start} eventos fallidos. Recuperados: ${result.recovered}; quedan ${result.still_failed}. El lote procesa hasta ${result.batch_limit}; vuelve a ejecutarlo para continuar. Se comienza otra vez por los fallos más antiguos, así que puede volver a intentar los mismos eventos fallidos más antiguos.`;
  }
  if (result.recovered === 0 && result.attempted > 0) {
    return `Se intentaron ${result.attempted} eventos y siguen fallidos ${result.still_failed}. Revisa las reglas, el período y las cuentas.`;
  }
  return `Recuperados ${result.recovered} eventos fallidos. ${result.still_failed === 0 ? "No quedan fallidos." : `Quedan ${result.still_failed} fallidos.`}`;
}

export const EVENT_TYPE_LABELS: Record<string, string> = {
  sale_credit: "Venta a crédito",
  sale_cash: "Venta de contado",
  cost_of_sale: "Costo de venta",
  purchase_credit: "Compra a crédito",
  supplier_payment_withholding: "Pago a proveedor con retención",
  customer_collection: "Cobro de cliente",
  consignment_sale: "Venta en consignación",
  consignment_settlement_payment: "Pago a propietario de consignación",
  commission_accrued: "Comisión devengada",
  commission_paid: "Comisión pagada",
  interest_income: "Ingreso por interés",
  transfer: "Transferencia",
  credit_note: "Nota de crédito",
  supplier_advance: "Anticipo a proveedor",
  supplier_advance_application: "Aplicación de anticipo a proveedor",
  supplier_credit_note: "Nota de crédito de proveedor",
  vehicle_cost_capitalized: "Costo capitalizado de vehículo",
  vehicle_cost_expensed: "Costo directo de vehículo",
  trade_in_received: "Permuta recibida"
};

export const EVENT_SOURCE_LABELS: Record<string, string> = {
  invoice_revenue: "Ingreso de factura",
  sale_order: "Orden de venta",
  invoice: "Factura",
  purchase: "Compra",
  supplier_payment: "Pago a proveedor",
  customer_collection: "Cobro de cliente",
  consignment: "Consignación",
  consignment_settlement_payment: "Pago a propietario de consignación",
  commission: "Comisión",
  transfer: "Transferencia",
  vehicle_cost_component: "Costo de vehículo",
  vehicle_cost_cogs_adjustment: "Ajuste COGS de vehículo",
  trade_in_received: "Permuta recibida"
};

export function eventSourceLabel(sourceType: string, labels: Record<string, string>): string {
  return labels[sourceType] ?? sourceType.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}
