"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";
import { fiscalSeriesErrorMessage, parseFiscalSeriesForm } from "@/lib/fiscal-series";
import type { ActionResult } from "@/lib/use-toast-action";

const text = (formData: FormData, name: string) => {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
};

// La edición pasa por `update_ncf_sequence`: valida el rango, el vencimiento y el siguiente número, comprueba que quien llama
// es propietario o administración y deja la auditoría. La tabla no admite escritura directa.
export const updateFiscalSeriesAction = withPermission("ncf", async (formData, dealerId): Promise<ActionResult> => {
  const sequenceId = text(formData, "sequence_id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sequenceId)) return { error: "Serie fiscal no encontrada" };

  const parsed = parseFiscalSeriesForm({
    range_start: text(formData, "range_start"),
    range_end: text(formData, "range_end"),
    expires_at: text(formData, "expires_at"),
    authorization_number: text(formData, "authorization_number"),
    next_number: text(formData, "next_number"),
    enabled: text(formData, "enabled")
  });
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("update_ncf_sequence", {
    p_dealer_id: dealerId,
    p_sequence_id: sequenceId,
    p_range_start: parsed.data.rangeStart,
    p_range_end: parsed.data.rangeEnd,
    p_expires_at: parsed.data.expiresAt,
    p_authorization_number: parsed.data.authorizationNumber,
    p_next_number: parsed.data.nextNumber,
    p_enabled: parsed.data.enabled
  });
  if (error) return { error: fiscalSeriesErrorMessage(error) };

  revalidatePath("/impuestos");
  revalidatePath("/impuestos/serie-fiscal");
  return { success: "Serie fiscal actualizada" };
});
