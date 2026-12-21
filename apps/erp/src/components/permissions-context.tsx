"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { PermissionKey } from "@/lib/permission-catalog";

const PermissionsContext = createContext<ReadonlySet<string>>(new Set());

/** Los permisos efectivos del usuario llegan una vez desde el layout del dashboard. */
export function PermissionsProvider({ permissions, children }: { permissions: readonly string[]; children: ReactNode }) {
  const set = useMemo(() => new Set(permissions), [permissions]);
  return <PermissionsContext.Provider value={set}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): ReadonlySet<string> {
  return useContext(PermissionsContext);
}

export function useCan(permission: PermissionKey): boolean {
  return usePermissions().has(permission);
}

/** Muestra a sus hijos solo si el usuario tiene el permiso (o alguno de la lista). */
export function Can({
  permission,
  anyOf,
  children
}: {
  permission?: PermissionKey;
  anyOf?: readonly PermissionKey[];
  children: ReactNode;
}) {
  const permissions = usePermissions();
  const allowed = permission ? permissions.has(permission) : (anyOf ?? []).some((key) => permissions.has(key));
  return allowed ? <>{children}</> : null;
}
