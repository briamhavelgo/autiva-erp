const CRM_ROLES = ["owner", "admin", "manager", "sales"] as const;

export function canAccessCRM(role: string | null | undefined, plan: string | null | undefined): boolean {
  return plan === "pro" && Boolean(role && (CRM_ROLES as readonly string[]).includes(role));
}
