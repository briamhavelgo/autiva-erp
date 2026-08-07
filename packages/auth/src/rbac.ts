import type { UserRole } from "@eltanque/database";

export type Permission =
  | "inventory:read"
  | "inventory:write"
  | "sales:read"
  | "sales:write"
  | "customers:read"
  | "customers:write"
  | "workshop:read"
  | "workshop:write"
  | "finance:read"
  | "finance:write"
  | "leads:read"
  | "leads:write"
  | "ncf:write"
  | "settings:write"
  | "reports:read";

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  owner: ["*"] as unknown as Permission[],
  admin: ["*"] as unknown as Permission[],
  manager: [
    "inventory:read", "inventory:write", "sales:read", "sales:write", "customers:read", "customers:write",
    "workshop:read", "workshop:write", "finance:read", "leads:read", "leads:write", "ncf:write", "reports:read"
  ],
  sales: ["inventory:read", "sales:read", "sales:write", "customers:read", "customers:write", "leads:read", "leads:write", "workshop:read", "reports:read"],
  finance: ["finance:read", "finance:write", "sales:read", "customers:read", "reports:read"],
  service: ["workshop:read", "workshop:write", "inventory:read", "customers:read"],
  mechanic: ["workshop:read", "workshop:write", "inventory:read"],
  viewer: [
    "inventory:read", "sales:read", "customers:read", "workshop:read", "finance:read",
    "leads:read", "reports:read"
  ]
};

export function can(role: UserRole, permission: Permission): boolean {
  const perms = ROLE_PERMISSIONS[role] ?? [];
  return perms.includes("*" as Permission) || perms.includes(permission);
}
