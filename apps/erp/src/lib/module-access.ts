import { requireActiveDealer } from "@autiva/auth";
import { redirect } from "next/navigation";
import type { PermissionKey } from "@/lib/permission-catalog";
import { getPermissions } from "@/lib/user-permissions";

/** Exige sesión con dealer activo y el permiso indicado (rol + ajustes del usuario); si no, /unauthorized. */
export async function requirePermissionKey(permission: PermissionKey) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has(permission)) redirect("/unauthorized");
  return session;
}
