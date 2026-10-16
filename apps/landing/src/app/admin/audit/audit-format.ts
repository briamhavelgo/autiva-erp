import { ACTION_LABELS } from "@/lib/format";

const ENTITY_LABELS: Record<string, string> = {
  dealer: "Concesionario",
  dealers: "Concesionarios",
  profile: "Perfil",
  profiles: "Perfiles",
  user: "Usuario",
  users: "Usuarios",
  vehicle: "Vehículo",
  vehicles: "Vehículos",
  customer: "Cliente",
  customers: "Clientes",
  sale_order: "Orden de venta",
  sale_orders: "Órdenes de venta",
  invoice: "Factura",
  invoices: "Facturas",
  repair_order: "Orden de taller",
  repair_orders: "Órdenes de taller",
  supplier: "Proveedor",
  suppliers: "Proveedores",
  commission: "Comisión",
  receivable: "Cuenta por cobrar",
  receivable_payment: "Cobro de cuenta por cobrar",
  payable: "Cuenta por pagar",
  supplier_payable_payment: "Pago a proveedor",
  foreign_service_payment: "Pago de servicio al exterior",
  ncf_sequence: "Secuencia NCF",
  dgii_report: "Reporte DGII",
  dgii_606_report: "Reporte DGII 606",
  dgii_607_report: "Reporte DGII 607",
  dgii_608_report: "Reporte DGII 608",
  dgii_609_report: "Reporte DGII 609",
  dgii_607_report_file: "Archivo del reporte DGII 607",
  supplier_tax_document: "Comprobante de proveedor",
  supplier_tax_document_source: "Documento soporte de proveedor",
  supplier_tax_document_payment: "Pago de comprobante de proveedor",
  dealer_ecf: "Configuración e-CF"
};

const EVENT_LABELS: Record<string, string> = {
  export_606: "Exportación DGII 606",
  export_607: "Exportación DGII 607",
  export_608: "Exportación DGII 608",
  export_609: "Exportación DGII 609",
  admin_create_user: "Creación de usuario",
  admin_assign_user: "Asignación de usuario",
  admin_set_user_active: "Cambio de estado de usuario",
  admin_toggle_superadmin: "Cambio de acceso SuperAdmin",
  admin_update_dealer: "Actualización de concesionario"
};

const META_LABELS: Record<string, string> = {
  period: "Período",
  records: "Registros",
  status: "Estado",
  plan: "Plan"
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getEvent(metadata: unknown): string | null {
  if (!isRecord(metadata) || typeof metadata.event !== "string") return null;
  return metadata.event;
}

function humanize(value: string): string {
  const normalized = value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").trim();
  return normalized ? normalized.charAt(0).toLocaleUpperCase("es-DO") + normalized.slice(1) : "-";
}

function formatEvent(event: string): string {
  return EVENT_LABELS[event] ?? humanize(event);
}

export function formatAuditAction(action: string, metadata: unknown): string {
  const event = getEvent(metadata);
  if (action === "custom" && event) return formatEvent(event);
  return ACTION_LABELS[action] ?? humanize(action);
}

export function formatAuditEntity(entity: string | null): string {
  if (!entity) return "-";
  return ENTITY_LABELS[entity] ?? humanize(entity);
}

export function formatAuditSummary(metadata: unknown, entityId: string | null): string {
  const summary: string[] = [];
  const event = getEvent(metadata);
  if (event) summary.push(formatEvent(event));

  if (isRecord(metadata)) {
    for (const key of ["period", "records", "status", "plan"]) {
      const value = metadata[key];
      if (typeof value !== "string" && typeof value !== "number") continue;
      const label = META_LABELS[key] ?? humanize(key);
      summary.push(`${label}: ${value}`);
    }
  }

  if (summary.length) return summary.slice(0, 3).join(" · ");
  return entityId ? `ID ${entityId.slice(0, 8)}` : "Ver detalle";
}
