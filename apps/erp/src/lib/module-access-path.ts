import { canViewModule, type Module } from "@/lib/permissions";

const MODULE_PATHS: Record<Module, string> = {
  inventory: "/inventory",
  purchases: "/purchases",
  sales: "/sales",
  customers: "/customers",
  workshop: "/workshop",
  warehouse: "/warehouse",
  claims: "/claims",
  finance: "/finance",
  ncf: "/ncf",
  branches: "/branches",
  users: "/users",
  audit: "/audit",
  settings: "/settings"
};

/** Guard de middleware: replica el canViewModule de los layouts antes de renderizar. */
export function canAccessPath(role: string, pathname: string): boolean {
  for (const mod of Object.keys(MODULE_PATHS) as Module[]) {
    const prefix = MODULE_PATHS[mod];
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return canViewModule(role, mod);
    }
  }
  return true;
}
