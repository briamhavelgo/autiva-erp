import {
  PERMISSION_MODULES,
  PERMISSIONS,
  defaultPermissionsForRole,
  viewKeyOf,
  type PermissionKey
} from "./permission-catalog";
import type { PermissionOverrides } from "./effective-permissions";

export interface PermissionChanges {
  grants: PermissionKey[];
  revokes: PermissionKey[];
  resets: PermissionKey[];
}

/**
 * Convierte lo que se marcó en la matriz en los ajustes que hay que guardar sobre el rol:
 * - lo marcado que el rol no da → `grants`; lo desmarcado que el rol sí da → `revokes`;
 * - lo que vuelve a coincidir con el rol y tenía un ajuste → `resets` (el ajuste se borra);
 * - lo que ya tiene el ajuste pedido no se envía otra vez.
 * Si un módulo queda sin `view`, sus funciones no se tocan: se conservan por si se vuelve a abrir el módulo.
 */
export function diffPermissions(
  role: string,
  desired: ReadonlySet<string>,
  currentOverrides: PermissionOverrides
): PermissionChanges {
  const roleDefaults = defaultPermissionsForRole(role);
  const changes: PermissionChanges = { grants: [], revokes: [], resets: [] };

  const closedModules = new Set(PERMISSION_MODULES.map((m) => m.value).filter((m) => !desired.has(viewKeyOf(m))));

  for (const def of PERMISSIONS) {
    const key = def.key as PermissionKey;
    if (closedModules.has(def.module) && key !== viewKeyOf(def.module)) continue;
    const want = desired.has(key);
    const fromRole = roleDefaults.has(key);
    const current = currentOverrides[key];
    if (want === fromRole) {
      if (current !== undefined) changes.resets.push(key);
    } else if (current !== want) {
      (want ? changes.grants : changes.revokes).push(key);
    }
  }
  return changes;
}

/** Cantidad de ajustes que hay sobre el rol (para mostrarla en la lista de usuarios). */
export function countOverrides(overrides: PermissionOverrides): number {
  return Object.keys(overrides).length;
}
