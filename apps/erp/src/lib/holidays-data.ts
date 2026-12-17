import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import type { HolidayRow } from "@/lib/holidays";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Los feriados oficiales y los días no laborables propios del concesionario, de la fecha más reciente a la más antigua. */
export async function loadHolidayRows(admin: AdminClient, dealerId: string): Promise<HolidayRow[]> {
  const { data, error } = await admin
    .from("business_holidays")
    .select("id, dealer_id, holiday_on, name, original_on")
    .or(`dealer_id.is.null,dealer_id.eq.${dealerId}`)
    .order("holiday_on", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: row.id,
    date: row.holiday_on,
    name: row.name,
    originalOn: row.original_on,
    scope: row.dealer_id ? "dealer" : "official"
  }));
}
