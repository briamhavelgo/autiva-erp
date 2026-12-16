import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { isComplianceOfficer, loadOfficerProfileId } from "@/lib/compliance-officer-data";
import { renderNotificationDigest } from "@/lib/notification-email";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Cuánto atrás se buscan avisos sin enviar: a un oficial recién designado no se le manda el historial viejo. */
export const OFFICER_DIGEST_DAYS = 30;
export const OFFICER_DIGEST_MAX_ITEMS = 50;

export interface OfficerDigestDeps {
  sendMail: (params: { to: string; subject: string; html: string }) => Promise<{ sent: boolean }>;
  erpUrl: string;
  crmUrl: string;
  now?: Date;
}

/**
 * Resumen por correo de los avisos de cumplimiento para el oficial designado, cuando no es el dueño (el dueño ya recibe
 * todo en su resumen). Cada aviso se marca aparte (`officer_email_sent_at`) para no repetirse. Devuelve `true` si se envió.
 */
export async function sendOfficerDigest(
  admin: AdminClient,
  dealer: { id: string; name: string },
  ownerId: string | null,
  deps: OfficerDigestDeps
): Promise<boolean> {
  const officerId = await loadOfficerProfileId(admin, dealer.id);
  if (!officerId || officerId === ownerId) return false;
  if (!(await isComplianceOfficer(admin, dealer.id, officerId))) return false;

  const { data: user, error: userError } = await admin.auth.admin.getUserById(officerId);
  const email = user?.user?.email;
  if (userError || !email) return false;

  const since = new Date((deps.now ?? new Date()).getTime() - OFFICER_DIGEST_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data: pending, error } = await admin
    .from("notifications")
    .select("id, type, title, body, link, app, created_at")
    .eq("dealer_id", dealer.id)
    .eq("audience", "compliance")
    .is("officer_email_sent_at", null)
    .gte("created_at", since)
    .order("created_at", { ascending: true })
    .limit(OFFICER_DIGEST_MAX_ITEMS);
  if (error || !pending?.length) return false;

  const digest = renderNotificationDigest({ dealerName: dealer.name, items: pending, erpUrl: deps.erpUrl, crmUrl: deps.crmUrl, recipient: "officer" });
  const mail = await deps.sendMail({ to: email, subject: digest.subject, html: digest.html });
  if (!mail.sent) return false;

  const { error: markError } = await admin
    .from("notifications")
    .update({ officer_email_sent_at: (deps.now ?? new Date()).toISOString() })
    .in("id", pending.map((item) => item.id));
  if (markError) throw new Error(markError.message);
  return true;
}
