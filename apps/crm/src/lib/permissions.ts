const CRM_ROLES = ["owner", "admin", "manager", "sales"] as const;

export function canAccessCRM(role: string | null | undefined): boolean {
  return Boolean(role && (CRM_ROLES as readonly string[]).includes(role));
}
