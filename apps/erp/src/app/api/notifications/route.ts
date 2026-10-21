import { NextResponse } from "next/server";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await getSession();
  if (!session?.dealer || !session.profile.is_active || session.dealer.status === "suspended") {
    return NextResponse.json({ error: "Sin sesión activa" }, { status: 401, headers: HEADERS });
  }
  if (session.profile.role !== "owner") {
    return NextResponse.json({ error: "Solo el owner recibe notificaciones" }, { status: 403, headers: HEADERS });
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: items, error }, { count }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, type, title, body, link, app, read_at, created_at")
      .eq("dealer_id", session.dealer.id)
      .order("created_at", { ascending: false })
      .limit(15),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("dealer_id", session.dealer.id)
      .is("read_at", null)
  ]);

  if (error) {
    return NextResponse.json({ error: "No se pudieron leer las notificaciones" }, { status: 500, headers: HEADERS });
  }

  return NextResponse.json({ items: items ?? [], unreadCount: count ?? 0 }, { headers: HEADERS });
}
