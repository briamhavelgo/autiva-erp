import { isMissingFunctionError, resolvePermissions } from "@/lib/effective-permissions";
import type { PermissionKey } from "@/lib/permission-catalog";

type PathRule = { prefix: string; anyOf: PermissionKey[] };

// Cada ruta exige el permiso `view` de su módulo (basta uno de la lista). Las más específicas van primero.
// Contabilidad y Finanzas son módulos distintos, pero Caja chica, Conciliación bancaria y Conceptos viven bajo
// /accounting y pertenecen a Finanzas. El módulo de comprobantes fiscales ("ncf") se reparte entre Facturación
// (/facturacion) e Impuestos (/impuestos); /ncf es la dirección anterior, que redirige a las nuevas.
const PATH_RULES: PathRule[] = [
  { prefix: "/accounting/petty-cash", anyOf: ["finance.view"] },
  { prefix: "/accounting/bank-reconciliation", anyOf: ["finance.view"] },
  { prefix: "/accounting/concepts", anyOf: ["finance.view"] },
  { prefix: "/accounting", anyOf: ["accounting.view"] },
  { prefix: "/finance", anyOf: ["finance.view"] },
  // Rentabilidad es el único informe con permiso fijo de Finanzas.
  { prefix: "/reports/profitability", anyOf: ["finance.view"] },
  { prefix: "/inventory", anyOf: ["inventory.view"] },
  { prefix: "/conduces", anyOf: ["inventory.view"] },
  { prefix: "/purchases", anyOf: ["purchases.view"] },
  { prefix: "/sales", anyOf: ["sales.view"] },
  { prefix: "/customers", anyOf: ["customers.view"] },
  { prefix: "/workshop", anyOf: ["workshop.view"] },
  { prefix: "/warehouse", anyOf: ["warehouse.view"] },
  { prefix: "/claims", anyOf: ["claims.view"] },
  { prefix: "/facturacion", anyOf: ["ncf.view"] },
  { prefix: "/impuestos", anyOf: ["ncf.view"] },
  { prefix: "/ncf", anyOf: ["ncf.view"] },
  // El registro de operaciones sospechosas es más restringido que el resto del panel de cumplimiento (Norma 02-2018, art. 39).
  // Aquí solo se sabe el permiso; el layout de la pantalla comprueba además la designación como oficial.
  { prefix: "/compliance/ros", anyOf: ["compliance.ros"] },
  { prefix: "/compliance", anyOf: ["compliance.view"] },
  { prefix: "/branches", anyOf: ["branches.view"] },
  { prefix: "/users", anyOf: ["users.view"] },
  { prefix: "/audit", anyOf: ["audit.view"] },
  { prefix: "/settings", anyOf: ["settings.view"] },
  // Pantallas fuera del grupo del dashboard: el contrato exige Ventas; la factura, Comprobantes fiscales o Ventas.
  { prefix: "/contracts", anyOf: ["sales.view"] },
  { prefix: "/invoices", anyOf: ["ncf.view", "sales.view"] }
];

const matchesPrefix = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`);

/** Permisos `view` que abren una ruta (basta uno), o `null` si la ruta no depende de ningún módulo. */
export function requiredViewPermissions(pathname: string): PermissionKey[] | null {
  for (const rule of PATH_RULES) {
    if (matchesPrefix(pathname, rule.prefix)) return rule.anyOf;
  }
  return null;
}

/** Guard por rol, sin ajustes de usuario: lo que da el rol por defecto. */
export function canAccessPath(role: string, pathname: string): boolean {
  const required = requiredViewPermissions(pathname);
  if (!required) return true;
  const granted = resolvePermissions(role);
  return required.some((key) => granted.has(key));
}

/** Lo mínimo que el guard necesita del cliente de Supabase del middleware. */
export interface PermissionRpcClient {
  rpc(
    fn: "has_permission",
    args: { p_permission: string }
  ): PromiseLike<{ data: unknown; error: { code?: string | null } | null }>;
}

/**
 * Guard del middleware: replica el permiso `view` de los layouts antes de renderizar, con los ajustes del usuario.
 * Si `has_permission` aún no existe (app desplegada antes que la migración), decide el rol por defecto.
 * Cualquier otro error del RPC niega el acceso.
 */
export async function canAccessPathForUser(role: string, pathname: string, client: PermissionRpcClient): Promise<boolean> {
  const required = requiredViewPermissions(pathname);
  if (!required) return true;

  for (const key of required) {
    const { data, error } = await client.rpc("has_permission", { p_permission: key });
    if (isMissingFunctionError(error)) return canAccessPath(role, pathname);
    if (!error && data === true) return true;
  }
  return false;
}
