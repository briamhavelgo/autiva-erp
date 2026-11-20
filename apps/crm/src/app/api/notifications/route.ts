import { NextResponse } from "next/server";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canAccessCRM } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (
    !session?.dealer ||
    !session.profile.is_active ||
    session.dealer.status === "suspended" ||
    !canAccessCRM(session.profile.role, session.dealer.plan)
  ) return NextResponse.json({ error: "Sin permisos para el CRM" }, { status: 403 });

  const supabase = await createSupabaseServerClient();
  const [{ data: items }, { count: unreadCount }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, title, body, link, app, read_at, created_at")
      .eq("dealer_id", session.dealer.id)
      .eq("app", "crm")
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", session.dealer.id)
      .eq("app", "crm")
      .is("read_at", null)
  ]);

  return NextResponse.json({ items: items ?? [], unreadCount: unreadCount ?? 0 });
}
