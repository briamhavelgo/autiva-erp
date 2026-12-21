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
  | "warehouse"
  | "claims"
  | "finance"
  | "ncf"
  | "compliance"
  | "branches"
  | "users"
  | "audit"
  | "settings";

export const MODULE_WRITE_ROLES: Record<Module, Role[]> = {
  inventory: ["owner", "admin", "manager", "sales"],
  purchases: ["owner", "admin", "manager", "sales"],
  sales: ["owner", "admin", "manager", "sales"],
  customers: ["owner", "admin", "manager", "sales", "finance"],
  workshop: ["owner", "admin", "manager", "service", "mechanic"],
  // Almacén de piezas: replica los RPC de `20261127120000_warehouse_parts.sql`. El mecánico consulta, no despacha.
  warehouse: ["owner", "admin", "manager", "service"],
  claims: ["owner", "admin", "manager", "service"],
  finance: ["owner", "admin", "manager", "finance"],
  ncf: ["owner", "admin", "manager", "finance"],
  // Panel de cumplimiento PLA/FT: lo atiende quien hace de oficial de cumplimiento. Replica la política RLS de cash_transaction_reports.
  compliance: ["owner", "admin", "manager", "finance"],
  branches: ["owner", "admin", "manager"],
  users: ["owner", "admin"],
  audit: ["owner", "admin"],
  settings: ["owner", "admin"]
};

export function canEditModule(role: string | null | undefined, module: Module): boolean {
  if (!role) return false;
  const allowed = MODULE_WRITE_ROLES[module];
  return allowed.includes(role as Role);
}

export const MODULE_READ_ROLES: Record<Module, Role[]> = {
  inventory: ["owner", "admin", "manager", "viewer", "sales", "service", "mechanic"],
  purchases: ["owner", "admin", "manager", "viewer", "sales"],
  sales: ["owner", "admin", "manager", "viewer", "sales"],
  customers: ["owner", "admin", "manager", "viewer", "sales", "finance", "service"],
  workshop: ["owner", "admin", "manager", "viewer", "service", "mechanic"],
  warehouse: ["owner", "admin", "manager", "viewer", "service", "mechanic"],
  claims: ["owner", "admin", "manager", "viewer", "service", "sales"],
  finance: ["owner", "admin", "manager", "viewer", "finance"],
  ncf: ["owner", "admin", "manager", "viewer", "finance"],
  compliance: ["owner", "admin", "manager", "finance"],
  branches: ["owner", "admin", "manager", "viewer"],
  users: ["owner", "admin", "manager", "viewer"],
  audit: ["owner", "admin", "manager", "viewer"],
  settings: ["owner", "admin"]
};

export function canViewModule(role: string | null | undefined, module: Module): boolean {
  if (!role) return false;
  const allowed = MODULE_READ_ROLES[module];
  return allowed.includes(role as Role);
}

/**
 * Roles que pueden leer documentos de una venta. Replica la política RLS `tenant_select` de
 * `documents` (`20261117220000_sale_document_dossier.sql`): si cambia allí, debe cambiar aquí.
 * Sirve para no mostrar «0 recibidos» cuando la consulta vuelve vacía porque RLS oculta las filas.
 * Ventas solo lee los ligados a una orden; los de oficina son de `DOCUMENT_OFFICE_READ_ROLES`.
 */
export const DOCUMENT_OFFICE_READ_ROLES: Role[] = ["owner", "admin", "manager", "viewer"];
export const DOCUMENT_SALE_READ_ROLES: Role[] = [...DOCUMENT_OFFICE_READ_ROLES, "sales"];

export function canReadDocuments(role: string | null | undefined): boolean {
  if (!role) return false;
  return DOCUMENT_SALE_READ_ROLES.includes(role as Role);
}

const CRM_ROLES: Role[] =["owner", "admin", "manager", "sales"];

export function canAccessCRM(role: string | null | undefined): boolean {
  if (!role) return false;
  return CRM_ROLES.includes(role as Role);
}

export function canAccessCRMForPlan(role: string | null | undefined, plan: string | null | undefined): boolean {
  return plan === "pro" && canAccessCRM(role);
}

/**
 * Quién puede ser el oficial de cumplimiento designado: los roles que ya entran al módulo de cumplimiento. Replica la
 * validación de `dealer_compliance_settings` en la base.
 */
export const COMPLIANCE_OFFICER_ROLES: Role[] = ["owner", "admin", "manager", "finance"];

export function canBeComplianceOfficer(role: string | null | undefined): boolean {
  if (!role) return false;
  return COMPLIANCE_OFFICER_ROLES.includes(role as Role);
}

/**
 * Casos de operaciones sospechosas: los leen el dueño y el administrador, que ejercen de oficial de cumplimiento, y el
 * oficial que el concesionario designe (`isOfficer`, ver `compliance-officer-data.ts`). La Norma 02-2018 (art. 39)
 * prohíbe revelar que se examina una operación por sospecha, así que ni quien la anotó la ve después. Replica la
 * política RLS de `suspicious_operation_cases`.
 */
export function canReviewSuspicions(role: string | null | undefined, isOfficer = false): boolean {
  if (role === "owner" || role === "admin") return true;
  return isOfficer && canBeComplianceOfficer(role);
}

/** Quién puede anotar una operación inusual: los roles que atienden a los clientes. Anotar no da acceso a leerla. */
export const SUSPICION_REPORT_ROLES: Role[] = ["owner", "admin", "manager", "sales", "finance", "service"];

export function canReportSuspicion(role: string | null | undefined): boolean {
  if (!role) return false;
  return SUSPICION_REPORT_ROLES.includes(role as Role);
}

export function canManageUsers(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

export function canApprovePayments(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function canConfigurePaymentPolicy(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin";
}
