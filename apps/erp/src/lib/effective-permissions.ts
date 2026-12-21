import {
  PERMISSION_KEYS,
  PERMISSION_MODULES,
  defaultPermissionsForRole,
  isPermissionKey,
  permissionsOfModule,
  viewKeyOf,
  type PermissionKey
} from "./permission-catalog";
import { ROLES } from "./permissions";

const KNOWN_ROLES: ReadonlySet<string> = new Set(ROLES.map((r) => r.value));

/** Ajustes de un usuario: clave -> `true` concede, `false` quita. Lo que no aparece sigue al rol. */
export type PermissionOverrides = Readonly<Record<string, boolean>>;

/**
 * Lo que queda guardado para un usuario: valor por defecto de su rol más sus ajustes, sin aplicar la regla de
 * `view`. Sirve para editar: una función concedida se recuerda aunque el módulo esté cerrado.
 */
export function storedPermissions(
  role: string | null | undefined,
  overrides: PermissionOverrides = {}
): Set<PermissionKey> {
  const granted = defaultPermissionsForRole(role);
  for (const [key, value] of Object.entries(overrides)) {
    if (!isPermissionKey(key)) continue;
    if (value) granted.add(key);
    else granted.delete(key);
  }
  return granted;
}

/**
 * Permisos efectivos de un usuario: valor por defecto de su rol más sus ajustes.
 * - `owner` conserva todo y no admite ajustes.
 * - Sin `view` de un módulo no hay ninguna función de ese módulo, aunque esté concedida.
 * - Claves desconocidas y roles desconocidos se ignoran.
 */
export function resolvePermissions(
  role: string | null | undefined,
  overrides: PermissionOverrides = {}
): Set<PermissionKey> {
  if (role === "owner") return new Set(PERMISSION_KEYS);
  if (!role || !KNOWN_ROLES.has(role)) return new Set();

  const granted = storedPermissions(role, overrides);

  for (const { value: module } of PERMISSION_MODULES) {
    if (granted.has(viewKeyOf(module))) continue;
    for (const def of permissionsOfModule(module)) granted.delete(def.key);
  }

  return granted;
}

/** Códigos de PostgREST/Postgres cuando la función aún no existe (migración sin aplicar todavía). */
const MISSING_FUNCTION_CODES = new Set(["PGRST202", "42883"]);

export function isMissingFunctionError(error: { code?: string | null } | null | undefined): boolean {
  return Boolean(error?.code && MISSING_FUNCTION_CODES.has(error.code));
}

export function hasPermission(granted: ReadonlySet<string>, key: PermissionKey): boolean {
  return granted.has(key);
}
