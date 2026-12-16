import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canBeComplianceOfficer, canReviewSuspicions, COMPLIANCE_OFFICER_ROLES } from "@/lib/permissions";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Usuario que el concesionario designó como oficial de cumplimiento, o `null` si no hay designación. */
export async function loadOfficerProfileId(admin: AdminClient, dealerId: string): Promise<string | null> {
  const { data, error } = await admin.from("dealer_compliance_settings").select("officer_profile_id").eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.officer_profile_id ?? null;
}

/**
 * ¿Este usuario es hoy el oficial designado? Se mira el estado actual del perfil: una persona desactivada o con un rol
 * que ya no entra a cumplimiento deja de serlo sin tocar la configuración. Replica `public.is_compliance_officer()`.
 */
export async function isComplianceOfficer(admin: AdminClient, dealerId: string, userId: string): Promise<boolean> {
  if ((await loadOfficerProfileId(admin, dealerId)) !== userId) return false;
  const { data, error } = await admin.from("profiles").select("role, is_active").eq("id", userId).eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data?.is_active) && canBeComplianceOfficer(data?.role);
}

/** ¿Puede este usuario leer y decidir los casos de operaciones sospechosas? Dueño, administrador u oficial designado. */
export async function canUserReviewSuspicions(admin: AdminClient, dealerId: string, userId: string, role: string | null | undefined): Promise<boolean> {
  if (canReviewSuspicions(role)) return true;
  if (!canBeComplianceOfficer(role)) return false;
  return canReviewSuspicions(role, await isComplianceOfficer(admin, dealerId, userId));
}

export interface OfficerCandidate {
  id: string;
  fullName: string;
  role: string;
}

/** Personal activo que puede designarse como oficial de cumplimiento. */
export async function loadOfficerCandidates(admin: AdminClient, dealerId: string): Promise<OfficerCandidate[]> {
  const { data, error } = await admin
    .from("profiles")
    .select("id, full_name, role")
    .eq("dealer_id", dealerId)
    .eq("is_active", true)
    .in("role", [...COMPLIANCE_OFFICER_ROLES])
    .order("full_name");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ id: row.id, fullName: row.full_name, role: row.role }));
}

/** La bandeja de avisos es del dueño y, solo con los avisos de cumplimiento, del oficial designado. */
export async function canReceiveNotifications(admin: AdminClient, dealerId: string, userId: string, role: string | null | undefined): Promise<boolean> {
  if (role === "owner") return true;
  if (!canBeComplianceOfficer(role)) return false;
  return isComplianceOfficer(admin, dealerId, userId);
}
