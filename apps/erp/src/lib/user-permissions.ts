import { cache } from "react";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession } from "@autiva/auth";
import { isPermissionKey, type PermissionKey } from "./permission-catalog";
import { isMissingFunctionError, resolvePermissions } from "./effective-permissions";

/**
 * Permisos efectivos del usuario de la sesión (rol + ajustes), una vez por solicitud.
 * - Normal: los devuelve `my_permissions()` en la base de datos.
 * - Si la función aún no existe (la app se desplegó antes que la migración): los valores por defecto de su rol, que
 *   es lo que regía antes. Solo en ese caso; cualquier otro error devuelve un conjunto vacío (nadie ve nada).
 */
export const getPermissions = cache(async (): Promise<ReadonlySet<PermissionKey>> => {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("my_permissions");
  if (!error && Array.isArray(data)) return new Set(data.filter(isPermissionKey));

  if (isMissingFunctionError(error)) {
    const session = await getSession();
    return resolvePermissions(session?.profile?.is_active ? session.profile.role : null);
  }
  return new Set();
});

/** Versión serializable para pasar a componentes cliente. */
export async function getPermissionList(): Promise<PermissionKey[]> {
  return [...(await getPermissions())].sort();
}
