"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";
import { refreshEcfStatus, transmitEcfInvoice } from "@/lib/ecf-transmission";

async function assertOwnInvoice(invoiceId: string, dealerId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("invoices").select("id").eq("id", invoiceId).eq("dealer_id", dealerId).maybeSingle();
  return Boolean(data);
}

export const retryEcfTransmissionAction = withPermission("sales", async (formData, dealerId) => {
  const invoiceId = String(formData.get("invoice_id"));
  if (!(await assertOwnInvoice(invoiceId, dealerId))) return { error: "Factura no encontrada" };

  const result = await transmitEcfInvoice(invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  if (!result.ok) return { error: `La transmisión falló: ${result.error}` };
  return { success: `Transmisión aceptada por la DGII (trackId ${result.trackId})` };
});

export const refreshEcfStatusAction = withPermission("sales", async (formData, dealerId) => {
  const invoiceId = String(formData.get("invoice_id"));
  if (!(await assertOwnInvoice(invoiceId, dealerId))) return { error: "Factura no encontrada" };

  const result = await refreshEcfStatus(invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  if (!result.ok) return { error: `No se pudo consultar el estado: ${result.error}` };
  return { success: `Estado actualizado: ${result.status}` };
});
