import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canReceiveNotifications } from "@/lib/compliance-officer-data";
import { PageHeader } from "@/components/page-header";
import { NotificationsList, type NotificationRow } from "./notifications-list";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireActiveDealer();
  if (!session.dealer || !(await canReceiveNotifications(createSupabaseAdminClient(), session.dealer.id, session.profile.id, session.profile.role))) redirect("/unauthorized");

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, app, read_at, created_at")
    .eq("dealer_id", session.dealer?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <PageHeader title="Notificaciones" description="Novedades de tu concesionario." />
      <NotificationsList items={(data ?? []) as NotificationRow[]} />
    </div>
  );
}
