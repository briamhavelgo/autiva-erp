import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { buildKycHistory, type DiffContext, type KycHistoryEntry } from "@/lib/kyc-history";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export const KYC_HISTORY_PAGE = 30;

export interface KycHistory {
  entries: KycHistoryEntry[];
  /** Total de versiones guardadas; puede ser mayor que las que se muestran. */
  total: number;
}

/** Versiones guardadas de la ficha de un cliente, de la más nueva a la más vieja. */
export async function loadKycHistory(
  supabase: SupabaseClient,
  dealerId: string,
  customerId: string,
  context: DiffContext,
  limit: number = KYC_HISTORY_PAGE
): Promise<KycHistory> {
  // Se pide una versión más para poder comparar la última que se muestra con la anterior.
  const { data, error, count } = await supabase
    .from("customer_kyc_versions")
    .select("version, event, changed_at, changed_by_name, snapshot", { count: "exact" })
    .eq("dealer_id", dealerId)
    .eq("customer_id", customerId)
    .order("version", { ascending: false })
    .limit(limit + 1);
  if (error) throw new Error("No se pudo cargar el historial de la ficha.");
  return { entries: buildKycHistory(data ?? [], context, limit), total: count ?? data?.length ?? 0 };
}

/**
 * Guarda una versión con el estado actual de la ficha. La arma la base de datos a partir de lo guardado y no repite
 * una versión idéntica a la anterior. Devuelve false si no se pudo registrar.
 */
export async function recordKycVersion(
  dealerId: string,
  customerId: string,
  event: string,
  userId: string
): Promise<boolean> {
  const { error } = await createSupabaseAdminClient().rpc("record_kyc_version", {
    p_dealer_id: dealerId,
    p_customer_id: customerId,
    p_event: event,
    p_user_id: userId
  });
  return !error;
}
