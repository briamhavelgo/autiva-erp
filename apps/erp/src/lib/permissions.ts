export const ROLES = [
  { value: "owner", label: "Dueño" },
  { value: "admin", label: "Administrador" },
  { value: "manager", label: "Gerente" },
  { value: "sales", label: "Ventas" },
  { value: "finance", label: "Finanzas" },
  { value: "service", label: "Servicio" },
  { value: "mechanic", label: "Mecánico" },
  { value: "viewer", label: "Solo lectura" }
] as const;

export type Role = (typeof ROLES)[number]["value"];

export const ROLE_LABELS: Record<string, string> = Object.fromEntries(
  ROLES.map((r) => [r.value, r.label])
);

export type Module =
  | "inventory"
  | "purchases"
  | "sales"
  | "customers"
  | "workshop"
  | "finance"
  | "ncf"
  | "branches"
  | "users"
  | "audit";

const MODULE_WRITE_ROLES: Record<Module, Role[]> = {
  inventory: ["owner", "admin", "manager", "sales"],
  purchases: ["owner", "admin", "manager", "sales"],
  sales: ["owner", "admin", "manager", "sales"],
  customers: ["owner", "admin", "manager", "sales", "finance"],
  workshop: ["owner", "admin", "manager", "service", "mechanic"],
  finance: ["owner", "admin", "manager", "finance"],
  ncf: ["owner", "admin", "manager", "finance"],
  branches: ["owner", "admin", "manager"],
  users: ["owner", "admin"],
  audit: ["owner", "admin"]
};

export function canEditModule(role: string | null | undefined, module: Module): boolean {
  if (!role) return false;
  const allowed = MODULE_WRITE_ROLES[module];
  return allowed.includes(role as Role);
}

export function canManageUsers(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}
