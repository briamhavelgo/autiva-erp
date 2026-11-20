import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canAccessCRM } from "@/lib/permissions";
import { NotificationsList, type NotificationRow } from "./notifications-list";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireActiveDealer();
  if (!canAccessCRM(session.profile.role, session.dealer?.plan) || session.dealer?.status === "suspended") {
    redirect("/unauthorized");
  }

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, app, read_at, created_at")
    .eq("dealer_id", session.dealer?.id ?? "")
    .eq("app", "crm")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <PageHeader title="Notificaciones" description="Recordatorios de acuerdos y seguimientos de tu concesionario." />
      <NotificationsList items={(data ?? []) as NotificationRow[]} />
    </div>
  );
}
