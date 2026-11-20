"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canAccessCRM } from "@/lib/permissions";

export async function markNotificationsReadAction(ids?: string[]): Promise<{ error?: string }> {
  const session = await getSession();
  if (
    !session?.dealer ||
    !session.profile.is_active ||
    session.dealer.status === "suspended" ||
    !canAccessCRM(session.profile.role, session.dealer.plan)
  ) return { error: "Sin permisos para el CRM" };

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("dealer_id", session.dealer.id)
    .eq("app", "crm")
    .is("read_at", null);
  if (ids?.length) query = query.in("id", ids.slice(0, 100));

  const { error } = await query;
  if (error) return { error: "No se pudieron marcar las notificaciones" };
  revalidatePath("/notifications");
  return {};
}
