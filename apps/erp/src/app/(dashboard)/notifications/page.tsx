import { redirect } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { NotificationsList, type NotificationRow } from "./notifications-list";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const session = await requireActiveDealer();
  if (session.profile.role !== "owner") redirect("/unauthorized");

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, type, title, body, link, app, read_at, created_at")
    .eq("dealer_id", session.dealer?.id ?? "")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-6">
      <PageHeader title="Notificaciones" description="Novedades del concesionario para el owner." />
      <NotificationsList items={(data ?? []) as NotificationRow[]} />
    </div>
  );
}
