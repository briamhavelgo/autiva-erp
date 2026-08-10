import type { SupabaseClient } from "@supabase/supabase-js";
import { decryptPii } from "@autiva/database";
import { validateDocument } from "./document-validation";

export async function verifyCustomerDocuments(supabase: SupabaseClient, customerId: string) {
  const { data: customer, error } = await supabase
    .from("customers")
    .select("id, cedula_enc, rnc_enc, cedula_verified, rnc_verified")
    .eq("id", customerId)
    .maybeSingle();
  if (error) throw error;
  if (!customer) return { customerId, skipped: true, reason: "Cliente no encontrado" };

  const updates: Record<string, boolean> = {};
  const results: Record<string, unknown> = {};
  if (customer.cedula_enc && !customer.cedula_verified) {
    const result = validateDocument(decryptPii(customer.cedula_enc), "cedula");
    results.cedula = result;
    if (result.verified) updates.cedula_verified = true;
  }
  if (customer.rnc_enc && !customer.rnc_verified) {
    const result = validateDocument(decryptPii(customer.rnc_enc), "rnc");
    results.rnc = result;
    if (result.verified) updates.rnc_verified = true;
  }
  if (Object.keys(updates).length) {
    const { error: updateError } = await supabase.from("customers").update(updates).eq("id", customer.id);
    if (updateError) throw updateError;
  }
  return { customerId, updates, results };
}
