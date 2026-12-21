"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";
import { refreshEcfStatus, transmitEcfInvoice } from "@/lib/ecf-transmission";
import { refreshEcfAdjustmentStatus, transmitEcfAdjustment } from "@/lib/ecf-adjustment-transmission";
import { buildAdjustmentIdempotencyKey, validateEcfAdjustment } from "@/lib/ecf-lifecycle";
import { submitAnecfForUnsentInvoice } from "@/lib/ecf-annulment";
import { type ActionResult } from "@/lib/use-toast-action";

async function assertOwnInvoice(invoiceId: string, dealerId: string) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("invoices").select("id").eq("id", invoiceId).eq("dealer_id", dealerId).maybeSingle();
  return Boolean(data);
}

const ADJUSTMENT_VALIDATION_MESSAGES: Record<string, string> = {
  INVALID_AMOUNT: "El monto debe ser un importe válido con máximo dos decimales y sin negativos.",
  DEBIT_CANNOT_CANCEL: "La nota de débito (E33) no admite devolución total; usa una nota de crédito (E34).",
  TOTAL_CREDIT_REQUIRED: "La devolución total debe cubrir exactamente el saldo impago de la factura.",
  TEXT_CORRECTION_MUST_BE_ZERO: "La corrección de texto se emite con monto e ITBIS en 0.",
  CREDIT_EXCEEDS_OUTSTANDING: "La nota de crédito no puede exceder el saldo impago de la factura."
};

function adjustmentErrorMessage(error: { code?: string; message: string }): string {
  if (error.code === "22023") return "Datos de la nota inválidos; revisa tipo, montos y motivo.";
  if (error.code === "23505") return "Ya existe una nota e-CF con estos mismos datos.";
  if (error.code === "42501") return "Tu rol no puede emitir notas e-CF; solicítala a un dueño, admin, gerente o finanzas.";
  if (error.code === "23514") return error.message;
  return error.message.replace(/^.*?:\s*/, "") || "No se pudo procesar la nota e-CF";
}

type AdjustmentActionResult = ActionResult & { adjustmentId?: string; encf?: string };

export const retryEcfTransmissionAction = withPermission("sales.invoice", async (formData, dealerId) => {
  const invoiceId = String(formData.get("invoice_id"));
  if (!(await assertOwnInvoice(invoiceId, dealerId))) return { error: "Factura no encontrada" };

  const result = await transmitEcfInvoice(invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  if (!result.ok) {
    const guidance = result.status === "unknown"
      ? "Consulta DGII/OFV por e-NCF antes de reintentar."
      : result.status === "not_sent"
        ? "No se confirmó un envío; puedes reintentar desde esta factura."
        : "Revisa el error antes de volver a enviar.";
    return { error: `${result.error} ${guidance}` };
  }
  if (result.route === "rfce_summary") {
    const message = result.status === "accepted"
      ? `RFCE ${result.encf} recibido y aceptado inmediatamente por DGII.`
      : result.status === "accepted_conditional"
        ? `RFCE ${result.encf} recibido con aceptación condicional por DGII.`
        : `DGII rechazó el RFCE ${result.encf}; revisa la respuesta antes de corregir el comprobante.`;
    return result.status === "rejected" ? { error: message } : { success: message };
  }
  return { success: `e-CF enviado a la DGII; aceptación pendiente (trackId ${result.trackId}).` };
});

export const refreshEcfStatusAction = withPermission("sales.invoice", async (formData, dealerId) => {
  const invoiceId = String(formData.get("invoice_id"));
  if (!(await assertOwnInvoice(invoiceId, dealerId))) return { error: "Factura no encontrada" };

  const result = await refreshEcfStatus(invoiceId);
  revalidatePath(`/invoices/${invoiceId}`);
  if (!result.ok) return { error: `No se pudo consultar el estado: ${result.error}` };
  return { success: `Estado actualizado: ${result.status}` };
});

export const createEcfAdjustmentAction = withPermission("ncf.ecf_adjustments", async (formData, dealerId, userId): Promise<AdjustmentActionResult> => {
  const invoiceId = String(formData.get("invoice_id") ?? "");
  const ecfType = String(formData.get("ecf_type") ?? "");
  const modificationCode = String(formData.get("modification_code") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const amount = Math.round(Number(String(formData.get("amount") ?? "").replace(",", ".")) * 100) / 100;
  const itbis = Math.round(Number(String(formData.get("itbis") ?? "").replace(",", ".")) * 100) / 100;
  if (!invoiceId) return { error: "Factura no encontrada" };
  if (ecfType !== "E33" && ecfType !== "E34") return { error: "Selecciona el tipo de nota" };
  if (modificationCode !== "1" && modificationCode !== "2" && modificationCode !== "3") return { error: "Selecciona el código de modificación" };
  if (reason.length < 5) return { error: "Describe el motivo de la nota (mínimo 5 caracteres)" };
  if (!Number.isFinite(amount) || !Number.isFinite(itbis) || amount < 0 || itbis < 0) {
    return { error: "El monto y el ITBIS deben ser importes válidos sin negativos." };
  }
  if (modificationCode === "2" && itbis !== 0) return { error: "La corrección de texto se emite con ITBIS en 0." };
  // originalOutstanding = amount: aquí solo se valida la forma; el saldo real lo decide reserve_ecf_adjustment (autoridad).
  const validation = validateEcfAdjustment({ ecfType, modificationCode, amount, originalOutstanding: amount });
  if (!validation.valid) return { error: ADJUSTMENT_VALIDATION_MESSAGES[validation.reason] ?? "La nota no cumple las reglas fiscales." };

  const total = Math.round((amount + itbis) * 100) / 100;
  const supabase = await createSupabaseServerClient();
  const { data: invoice } = await supabase
    .from("invoices")
    .select("id, ncf, status, currency")
    .eq("id", invoiceId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!invoice) return { error: "Factura no encontrada" };
  if (invoice.status === "cancelled") return { error: "La factura está anulada; no admite notas" };

  const idempotencyKey = buildAdjustmentIdempotencyKey({
    originalInvoiceId: invoiceId,
    ecfType,
    modificationCode,
    amount,
    itbis,
    total,
    currency: invoice.currency,
    reason
  });

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.rpc("reserve_ecf_adjustment", {
    p_dealer_id: dealerId,
    p_original_invoice_id: invoiceId,
    p_ecf_type: ecfType,
    p_modification_code: modificationCode,
    p_amount: amount,
    p_itbis: itbis,
    p_total: total,
    p_currency: invoice.currency,
    p_reason: reason,
    p_idempotency_key: idempotencyKey,
    p_actor: userId
  });
  if (error) return { error: adjustmentErrorMessage(error) };
  if (!data) return { error: "No se pudo reservar la nota e-CF" };

  await logAudit({
    action: "ncf",
    entity: "ecf_adjustment",
    entityId: data.id,
    meta: { event: "reserved", invoice_id: invoiceId, ecf_type: ecfType, modification_code: modificationCode, amount, itbis, total, encf: data.encf },
    dealerId,
    actorId: userId
  });
  revalidatePath(`/invoices/${invoiceId}`);
  return {
    success: `Nota ${ecfType} ${data.encf ?? ""} reservada; transmítela para enviarla a la DGII.`,
    adjustmentId: data.id,
    encf: data.encf ?? undefined
  };
});

export const transmitEcfAdjustmentAction = withPermission("ncf.ecf_adjustments", async (formData, dealerId) => {
  const adjustmentId = String(formData.get("adjustment_id") ?? "");
  if (!adjustmentId) return { error: "Nota no encontrada" };
  const supabase = await createSupabaseServerClient();
  const { data: adjustment } = await supabase
    .from("ecf_adjustments")
    .select("id, original_invoice_id, encf")
    .eq("id", adjustmentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!adjustment) return { error: "Nota no encontrada" };

  const result = await transmitEcfAdjustment(adjustmentId);
  revalidatePath(`/invoices/${adjustment.original_invoice_id}`);
  if (!result.ok) {
    const guidance = result.status === "unknown"
      ? "Consulta DGII/OFV por e-NCF antes de reintentar."
      : result.status === "not_sent"
        ? "No se confirmó un envío; puedes reintentar desde esta factura."
        : "";
    return { error: `${result.error}${guidance ? ` ${guidance}` : ""}` };
  }
  if (result.status === "sent") {
    return { success: `Nota ${adjustment.encf ?? ""} enviada a la DGII; aceptación pendiente.` };
  }
  return { success: `Nota ${adjustment.encf ?? ""} aceptada por la DGII y contabilizada en la CxC.` };
});

export const refreshEcfAdjustmentAction = withPermission("ncf.ecf_adjustments", async (formData, dealerId) => {
  const adjustmentId = String(formData.get("adjustment_id") ?? "");
  if (!adjustmentId) return { error: "Nota no encontrada" };
  const supabase = await createSupabaseServerClient();
  const { data: adjustment } = await supabase
    .from("ecf_adjustments")
    .select("id, original_invoice_id, status")
    .eq("id", adjustmentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!adjustment) return { error: "Nota no encontrada" };

  const result = await refreshEcfAdjustmentStatus(adjustmentId);
  revalidatePath(`/invoices/${adjustment.original_invoice_id}`);
  if (!result.ok) return { error: `No se pudo consultar el estado: ${result.error}` };
  if (result.status === "accepted" || result.status === "accepted_conditional") {
    return { success: `Nota ${result.status === "accepted" ? "aceptada" : "aceptada condicionalmente"} por la DGII y contabilizada en la CxC.` };
  }
  return { success: `Estado de la nota actualizado: ${result.status}` };
});

export const cancelInvoiceAction = withPermission("ncf.cancel_invoice", async (formData, dealerId, userId) => {
  const invoiceId = String(formData.get("invoice_id"));
  const cancellationType = Number(formData.get("cancellation_type"));
  const notes = typeof formData.get("notes") === "string" ? String(formData.get("notes")).trim() : "";
  if (!invoiceId) return { error: "Factura no encontrada" };
  if (!Number.isInteger(cancellationType) || cancellationType < 1 || cancellationType > 10) {
    return { error: "Selecciona el motivo de la anulacion" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: invoice } = await supabase.from("invoices").select("id, ncf, status, order_id").eq("id", invoiceId).eq("dealer_id", dealerId).maybeSingle();
  if (!invoice) return { error: "Factura no encontrada" };
  if (invoice.status === "cancelled") return { error: "La factura ya esta anulada" };
  let vehicleId: string | null = null;
  if (invoice.order_id) {
    const { data: order } = await supabase
      .from("sale_orders")
      .select("vehicle_id")
      .eq("id", invoice.order_id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    vehicleId = order?.vehicle_id ?? null;
  }

  const isEcf = invoice.ncf.startsWith("E");
  if (isEcf) {
    if (formData.get("ecf_not_sent_confirmed") !== "on") {
      return { error: "Confirma que el e-CF no se envio a DGII ni se entrego al receptor." };
    }
    const annulment = await submitAnecfForUnsentInvoice({
      invoiceId,
      dealerId,
      actorId: userId,
      reason: notes,
      recipientNotSentConfirmed: true
    });
    if (annulment.status !== "accepted") return { error: annulment.error };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("cancel_invoice_transaction", {
    p_dealer_id: dealerId,
    p_invoice_id: invoiceId,
    p_actor: userId,
    p_cancellation_type: cancellationType,
    p_notes: notes
  });
  if (error) return { error: error.message.replace(/^.*?:\s*/, "") || "No se pudo anular la factura" };

  await logAudit({
    action: "custom",
    entity: "invoice",
    entityId: invoiceId,
    meta: { event: "cancelled", cancellation_type: cancellationType, ncf: invoice.ncf, method: isEcf ? "ANECF" : "608" },
    dealerId,
    actorId: userId
  });
  revalidatePath(`/invoices/${invoiceId}`);
  if (!isEcf) revalidatePath("/impuestos/608");
  revalidatePath("/sales");
  if (vehicleId) revalidateVehicle(vehicleId);
  else revalidatePath("/inventory");
  return {
    success: isEcf
      ? `e-NCF ${invoice.ncf} anulado por ANECF; la solicitud y respuesta quedaron archivadas.`
      : `NCF ${invoice.ncf} anulado; aparece en el 608 del mes`
  };
});
