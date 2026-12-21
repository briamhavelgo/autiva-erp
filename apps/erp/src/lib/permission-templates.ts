import type { PermissionKey } from "./permission-catalog";

export interface PermissionTemplate {
  id: string;
  label: string;
  description: string;
  /** Permisos que quedan marcados al aplicarla; todo lo demás queda desmarcado. */
  permissions: readonly PermissionKey[];
}

/**
 * Punto de partida para quien lleva las operaciones de venta de un vehículo y el seguimiento al cliente, sin
 * contabilidad ni compra o alta de vehículos. Solo rellena la matriz: quien la aplica revisa y guarda.
 */
export const PERMISSION_TEMPLATES: readonly PermissionTemplate[] = [
  {
    id: "administrativa-operaciones",
    label: "Administrativa de operaciones",
    description:
      "Ventas y expediente, seguimiento a clientes y reclamaciones, cobros, solicitudes de pago a proveedores, caja chica, " +
      "GPS y pedidos de piezas. Sin Contabilidad, sin crear ni comprar vehículos.",
    permissions: [
      "sales.view", "sales.create", "sales.confirm", "sales.edit_context", "sales.documents", "sales.review_documents",
      "sales.delivery", "sales.reservations", "sales.referrals",
      "customers.view", "customers.create", "customers.edit", "customers.verify_documents",
      "claims.view", "claims.create", "claims.status", "claims.followup",
      "inventory.view", "inventory.tracking",
      "finance.view", "finance.receipts", "finance.payment_requests", "finance.petty_cash",
      "warehouse.view", "warehouse.entry", "warehouse.exit"
    ]
  }
];
