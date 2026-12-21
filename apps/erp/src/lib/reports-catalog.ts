import type { Module } from "@/lib/permissions";

export type ReportCategoryId = "sales" | "receivables" | "payables" | "inventory" | "profitability";

export interface ReportCatalogItem {
  id: string;
  href: string;
  title: string;
  description: string;
  category: ReportCategoryId;
  module: Module;
}

export interface ReportCategoryMeta {
  id: ReportCategoryId;
  label: string;
  description: string;
}

export interface VisibleReportCategory extends ReportCategoryMeta {
  reports: ReportCatalogItem[];
}

export const REPORT_CATEGORIES: readonly ReportCategoryMeta[] = [
  {
    id: "sales",
    label: "Ventas",
    description: "Facturación emitida, reservas para dealers, referidos y desempeño comercial."
  },
  {
    id: "receivables",
    label: "Cuentas por cobrar",
    description: "Saldos, antigüedad, estados de cuenta y recibos de clientes."
  },
  {
    id: "payables",
    label: "Cuentas por pagar",
    description: "Antigüedad de saldos y estado de cuenta de proveedores."
  },
  {
    id: "inventory",
    label: "Inventario y consignaciones",
    description: "Unidades propias, costos capitalizados y consignaciones."
  },
  {
    id: "profitability",
    label: "Costos y rentabilidad",
    description: "Costo de venta, trazabilidad por VIN y margen histórico."
  }
];

export const REPORTS_CATALOG: readonly ReportCatalogItem[] = [
  {
    id: "sales",
    href: "/reports/sales",
    title: "Reporte de ventas",
    description: "Facturas emitidas y sus datos comerciales.",
    category: "sales",
    module: "sales"
  },
  {
    id: "dealer-reservations",
    href: "/reports/dealer-reservations",
    title: "Reservas para dealers",
    description: "Reservas activas, vencidas, canceladas y las que terminaron en venta.",
    category: "sales",
    module: "sales"
  },
  {
    id: "referrals",
    href: "/reports/referrals",
    title: "Referidos y conversiones",
    description: "Referidos registrados y los que generaron una reserva o una venta.",
    category: "sales",
    module: "sales"
  },
  {
    id: "receivables",
    href: "/reports/receivables",
    title: "Cuentas por cobrar",
    description: "Saldo y vencimientos según el auxiliar de cuentas por cobrar.",
    category: "receivables",
    module: "finance"
  },
  {
    id: "receivables-aging",
    href: "/reports/receivables-aging",
    title: "Antigüedad de saldos",
    description: "Antigüedad desde el inicio de cada CxC; el saldo aplicado es actual.",
    category: "receivables",
    module: "finance"
  },
  {
    id: "receivables-statement",
    href: "/reports/receivables-statement",
    title: "Estado de cuenta",
    description: "Facturas, cuentas por cobrar, vencimientos y cobros en orden cronológico.",
    category: "receivables",
    module: "finance"
  },
  {
    id: "receivables-receipts",
    href: "/reports/receivables-receipts",
    title: "Recibos y anticipos",
    description: "Pagos de CxC y anticipos de órdenes sin aplicar a una cuenta por cobrar.",
    category: "receivables",
    module: "finance"
  },
  {
    id: "receivables-by-client",
    href: "/reports/receivables-by-client",
    title: "Saldo por cliente",
    description: "Total, pagos aplicados y saldo por cliente y moneda.",
    category: "receivables",
    module: "finance"
  },
  {
    id: "payables-aging",
    href: "/reports/payables-aging",
    title: "Antigüedad de cuentas por pagar",
    description: "Saldo por proveedor y moneda en tramos de 0-30, 31-60, 61-90 y más de 90 días.",
    category: "payables",
    module: "finance"
  },
  {
    id: "payables-statement",
    href: "/reports/payables-statement",
    title: "Estado de cuenta del proveedor",
    description: "Cuentas por pagar, pagos y retenciones de un proveedor con el saldo corriente.",
    category: "payables",
    module: "finance"
  },
  {
    id: "inventory",
    href: "/reports/inventory",
    title: "Inventario propio",
    description: "Unidades propias y costos capitalizados validados.",
    category: "inventory",
    module: "inventory"
  },
  {
    id: "consignments",
    href: "/reports/consignments",
    title: "Consignaciones",
    description: "Unidades de terceros, condiciones registradas y estado operativo.",
    category: "inventory",
    module: "purchases"
  },
  {
    id: "conduces",
    href: "/reports/conduces",
    title: "Conduces de salida",
    description: "Vehículos fuera ahora, atrasados, pendientes de firma e historial por vehículo y cliente.",
    category: "inventory",
    module: "inventory"
  },
  {
    id: "cost-of-sales",
    href: "/reports/cost-of-sales",
    title: "Costo de venta",
    description: "Costo reconocido y margen almacenado por unidad.",
    category: "profitability",
    module: "finance"
  },
  {
    id: "vehicle-history",
    href: "/reports/vehicle-history",
    title: "Historial por vehículo",
    description: "Eventos comerciales, costos y asientos por VIN.",
    category: "profitability",
    module: "finance"
  },
  {
    id: "profitability",
    href: "/reports/profitability",
    title: "Rentabilidad histórica",
    description: "Margen congelado por VIN con costo validado o pendiente.",
    category: "profitability",
    module: "finance"
  }
];

/** Devuelve los reportes del catálogo visibles para el rol indicado. */
export function getVisibleReports(permissions: ReadonlySet<string>): ReportCatalogItem[] {
  return REPORTS_CATALOG.filter((report) => permissions.has(`${report.module}.view`));
}

/** Indica si el rol tiene acceso a al menos un reporte del módulo. */
export function canViewAnyReport(permissions: ReadonlySet<string>): boolean {
  return getVisibleReports(permissions).length > 0;
}

/** Agrupa los reportes visibles por categoría, omitiendo categorías vacías. */
export function getVisibleReportCategories(permissions: ReadonlySet<string>): VisibleReportCategory[] {
  const visible = getVisibleReports(permissions);
  return REPORT_CATEGORIES.map((category) => ({
    ...category,
    reports: visible.filter((report) => report.category === category.id)
  })).filter((category) => category.reports.length > 0);
}
