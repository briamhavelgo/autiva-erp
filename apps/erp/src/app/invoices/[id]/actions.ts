"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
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

export const cancelInvoiceAction = withPermission("ncf", async (formData, dealerId, userId) => {
  const invoiceId = String(formData.get("invoice_id"));
  const cancellationType = Number(formData.get("cancellation_type"));
  const notes = typeof formData.get("notes") === "string" ? String(formData.get("notes")).trim() : "";
  if (!invoiceId) return { error: "Factura no encontrada" };
  if (!Number.isInteger(cancellationType) || cancellationType < 1 || cancellationType > 10) {
    return { error: "Selecciona el motivo de la anulación" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: invoice } = await supabase.from("invoices").select("id, ncf, status").eq("id", invoiceId).eq("dealer_id", dealerId).maybeSingle();
  if (!invoice) return { error: "Factura no encontrada" };
  if (invoice.status === "cancelled") return { error: "La factura ya está anulada" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("cancel_invoice_transaction", {
    p_dealer_id: dealerId,
    p_invoice_id: invoiceId,
    p_actor: userId,
    p_cancellation_type: cancellationType,
    p_notes: notes
  });
  if (error) return { error: error.message.replace(/^.*?:\s*/, "") || "No se pudo anular la factura" };

  await logAudit({ action: "custom", entity: "invoice", entityId: invoiceId, meta: { event: "cancelled", cancellation_type: cancellationType, ncf: invoice.ncf }, dealerId });
  revalidatePath(`/invoices/${invoiceId}`);
  revalidatePath("/ncf/608");
  revalidatePath("/sales");
  return { success: `NCF ${invoice.ncf} anulado; aparece en el 608 del mes` };
});
