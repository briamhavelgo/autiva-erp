/**
 * Puente entre las compras de vehículos (inventario + órdenes de compra) y
 * los comprobantes de proveedor del 606. Puro y determinístico: recibe las
 * filas ya consultadas y decide qué compras están pendientes de registrar.
 *
 * Reglas:
 * - Solo se marca pendiente una compra con vehículo, proveedor e identidad
 *   fiscal (nº de factura/NCF), porque sin eso no hay comprobante que reportar.
 * - Una compra queda cubierta si el documento 606 activo la referencia por
 *   `purchase_order_id` o si existe un documento activo con su mismo
 *   proveedor + NCF (una factura por lote cubre varias órdenes).
 */

export type VehiclePurchaseOrderRow = {
  id: string;
  po_no: string;
  supplier_id: string | null;
  dealer_invoice_no: string | null;
  subtotal: number;
  itbis: number;
  total: number;
  currency: "DOP" | "USD";
  suppliers: { name: string; rnc: string | null } | null;
  purchase_order_items: Array<{
    vehicles: {
      id: string;
      dealer_invoice_no: string | null;
      acquired_at: string | null;
      make: string;
      model: string;
      year: number;
      vin: string;
    } | null;
  }> | null;
};

export type ActiveSupplierDocumentRow = {
  purchase_order_id: string | null;
  ncf: string;
  supplier_id: string | null;
};

export interface PendingVehiclePurchase {
  id: string;
  po_no: string;
  vehicleLabel: string;
  vin: string;
  supplierName: string;
  total: number;
  currency: "DOP" | "USD";
}

export interface VehiclePurchasePrefill {
  purchaseOrderId: string;
  poNo: string;
  vehicleLabel: string;
  supplierId: string | null;
  supplierName: string;
  supplierDocument: string | null;
  ncf: string;
  issueDate: string | null;
  expenseType: number;
  amountGoods: number;
  itbis: number;
  currency: "DOP" | "USD";
}

function firstVehicle(order: VehiclePurchaseOrderRow) {
  return order.purchase_order_items?.map((item) => item.vehicles).find((vehicle) => vehicle) ?? null;
}

function vehicleLabel(vehicle: { make: string; model: string; year: number }): string {
  return `${vehicle.make} ${vehicle.model} ${vehicle.year}`.trim();
}

function invoiceNumber(order: VehiclePurchaseOrderRow): string {
  return (order.dealer_invoice_no ?? firstVehicle(order)?.dealer_invoice_no ?? "").trim().toUpperCase();
}

export function findPendingVehiclePurchases(
  orders: VehiclePurchaseOrderRow[],
  documents: ActiveSupplierDocumentRow[]
): PendingVehiclePurchase[] {
  const linkedOrderIds = new Set<string>();
  const linkedSupplierNcf = new Set<string>();
  for (const document of documents) {
    if (document.purchase_order_id) linkedOrderIds.add(document.purchase_order_id);
    if (document.supplier_id && document.ncf) linkedSupplierNcf.add(`${document.supplier_id}|${document.ncf.toUpperCase()}`);
  }

  const pending: PendingVehiclePurchase[] = [];
  for (const order of orders) {
    const vehicle = firstVehicle(order);
    if (!vehicle) continue;
    const ncf = invoiceNumber(order);
    if (!order.supplier_id || !ncf) continue;
    if (linkedOrderIds.has(order.id)) continue;
    if (linkedSupplierNcf.has(`${order.supplier_id}|${ncf}`)) continue;
    pending.push({
      id: order.id,
      po_no: order.po_no,
      vehicleLabel: vehicleLabel(vehicle),
      vin: vehicle.vin,
      supplierName: order.suppliers?.name ?? "Proveedor",
      total: Number(order.total),
      currency: order.currency
    });
  }
  return pending;
}

export function buildVehiclePurchasePrefill(order: VehiclePurchaseOrderRow): VehiclePurchasePrefill | null {
  const vehicle = firstVehicle(order);
  if (!vehicle) return null;
  const ncf = invoiceNumber(order);
  if (!ncf) return null;

  return {
    purchaseOrderId: order.id,
    poNo: order.po_no,
    vehicleLabel: vehicleLabel(vehicle),
    supplierId: order.supplier_id,
    supplierName: order.suppliers?.name ?? "",
    supplierDocument: order.suppliers?.rnc ?? null,
    ncf,
    issueDate: vehicle.acquired_at ? vehicle.acquired_at.slice(0, 10) : null,
    // 09 · Costo de venta: los vehículos comprados para reventa forman parte del costo.
    expenseType: 9,
    amountGoods: Number(order.subtotal),
    itbis: Number(order.itbis),
    currency: order.currency
  };
}
