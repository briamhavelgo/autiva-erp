import { canBeComplianceOfficer, canViewModule, type Module } from "@/lib/permissions";

// Un módulo puede tener varias secciones en el menú. El de comprobantes fiscales ("ncf") se reparte entre Facturación
// (/facturacion) e Impuestos (/impuestos); /ncf es la dirección anterior, que redirige a las nuevas.
const MODULE_PATHS: Record<Module, string[]> = {
  inventory: ["/inventory", "/conduces"],
  purchases: ["/purchases"],
  sales: ["/sales"],
  customers: ["/customers"],
  workshop: ["/workshop"],
  warehouse: ["/warehouse"],
  claims: ["/claims"],
  // Contabilidad cuelga del permiso de Finanzas, igual que su layout; Rentabilidad es el único informe con ese permiso fijo.
  finance: ["/finance", "/accounting", "/reports/profitability"],
  ncf: ["/facturacion", "/impuestos", "/ncf"],
  compliance: ["/compliance"],
  branches: ["/branches"],
  users: ["/users"],
  audit: ["/audit"],
  settings: ["/settings"]
};

// Pantallas fuera del grupo del dashboard que se abren con el permiso de lectura de cualquiera de varios módulos:
// el contrato exige Ventas y la factura, Comprobantes fiscales o Ventas (igual que su página).
const ANY_MODULE_PATHS: Array<{ prefix: string; modules: Module[] }> = [
  { prefix: "/contracts", modules: ["sales"] },
  { prefix: "/invoices", modules: ["ncf", "sales"] }
];

const matchesPrefix = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Guard de middleware: replica el canViewModule de los layouts antes de renderizar. */
export function canAccessPath(role: string, pathname: string): boolean {
  // El registro de operaciones sospechosas es más restringido que el resto del panel de cumplimiento (Norma 02-2018, art. 39):
  // dueño, administrador y el oficial designado. Aquí solo se sabe el rol, así que pasan los roles que pueden ser oficial;
  // el layout de la pantalla comprueba la designación.
  if (matchesPrefix(pathname, "/compliance/ros")) return canBeComplianceOfficer(role);
  for (const mod of Object.keys(MODULE_PATHS) as Module[]) {
    for (const prefix of MODULE_PATHS[mod]) {
      if (matchesPrefix(pathname, prefix)) return canViewModule(role, mod);
    }
  }
  for (const { prefix, modules } of ANY_MODULE_PATHS) {
    if (matchesPrefix(pathname, prefix)) return modules.some((mod) => canViewModule(role, mod));
  }
  return true;
}
