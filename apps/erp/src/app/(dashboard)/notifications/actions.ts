"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canReceiveNotifications } from "@/lib/compliance-officer-data";

export interface NotificationActionResult {
  error?: string;
  success?: string;
}

export async function markNotificationsReadAction(ids?: string[]): Promise<NotificationActionResult> {
  const session = await getSession();
  if (!session?.dealer || !session.profile.is_active || !(await canReceiveNotifications(createSupabaseAdminClient(), session.dealer.id, session.profile.id, session.profile.role))) {
    return { error: "Solo el owner o el oficial de cumplimiento pueden gestionar sus notificaciones" };
  }

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("dealer_id", session.dealer.id)
    .is("read_at", null);
  if (ids?.length) {
    query = query.in("id", ids.slice(0, 100));
  }

  const { error } = await query;
  if (error) return { error: "No se pudieron marcar las notificaciones" };

  revalidatePath("/notifications");
  return { success: "Notificaciones marcadas como leídas" };
}
