import { canViewModule, type Module } from "@/lib/permissions";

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
  finance: ["/finance"],
  ncf: ["/facturacion", "/impuestos", "/ncf"],
  branches: ["/branches"],
  users: ["/users"],
  audit: ["/audit"],
  settings: ["/settings"]
};

/** Guard de middleware: replica el canViewModule de los layouts antes de renderizar. */
export function canAccessPath(role: string, pathname: string): boolean {
  for (const mod of Object.keys(MODULE_PATHS) as Module[]) {
    for (const prefix of MODULE_PATHS[mod]) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        return canViewModule(role, mod);
      }
    }
  }
  return true;
}
