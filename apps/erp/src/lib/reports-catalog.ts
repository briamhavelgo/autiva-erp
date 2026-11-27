import { canViewModule, type Module } from "@/lib/permissions";

export type ReportCategoryId = "sales" | "receivables" | "inventory" | "profitability";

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
export function getVisibleReports(role: string | null | undefined): ReportCatalogItem[] {
  return REPORTS_CATALOG.filter((report) => canViewModule(role, report.module));
}

/** Indica si el rol tiene acceso a al menos un reporte del módulo. */
export function canViewAnyReport(role: string | null | undefined): boolean {
  return getVisibleReports(role).length > 0;
}

/** Agrupa los reportes visibles por categoría, omitiendo categorías vacías. */
export function getVisibleReportCategories(role: string | null | undefined): VisibleReportCategory[] {
  const visible = getVisibleReports(role);
  return REPORT_CATEGORIES.map((category) => ({
    ...category,
    reports: visible.filter((report) => report.category === category.id)
  })).filter((category) => category.reports.length > 0);
}
