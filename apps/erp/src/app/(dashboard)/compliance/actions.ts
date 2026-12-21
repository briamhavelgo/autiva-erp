"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { loadOrderCashUsd } from "@/lib/compliance-panel-data";
import { parseCashReportDecision, parseReopenReason } from "@/lib/compliance-panel";
import { configFromRow, todayInSantoDomingo } from "@/lib/kyc";

// Registro del Reporte de Transacciones en Efectivo (Norma 02-2018, art. 34). El sistema no envía nada a la UAF: el
// oficial hace el reporte por su cuenta y aquí deja constancia (fecha, acuse) o el motivo por el que no corresponde.
// La tabla solo se escribe desde el servidor.

function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export const saveCashReportAction = withPermission("compliance.cash_reports", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = z.uuid().safeParse(field(formData, "sale_order_id"));
  if (!orderId.success) return { error: "Operación inválida" };

  const today = todayInSantoDomingo();
  const parsed = parseCashReportDecision(
    { status: field(formData, "status"), reportedOn: field(formData, "reported_on"), reference: field(formData, "reference"), note: field(formData, "note") },
    today
  );
  if ("error" in parsed) return { error: parsed.error };
  const decision = parsed.value;

  const admin = createSupabaseAdminClient();
  const [{ data: order, error: orderError }, { data: settings, error: settingsError }, { data: existing, error: existingError }] = await Promise.all([
    admin.from("sale_orders").select("id").eq("id", orderId.data).eq("dealer_id", dealerId).maybeSingle(),
    admin.from("dealer_compliance_settings").select("*").eq("dealer_id", dealerId).maybeSingle(),
    admin.from("cash_transaction_reports").select("id").eq("dealer_id", dealerId).eq("sale_order_id", orderId.data).maybeSingle()
  ]);
  if (orderError || settingsError || existingError) return { error: "No se pudo leer la operación" };
  if (!order) return { error: "Operación no encontrada" };

  // El monto queda como evidencia de lo que se reportó: el efectivo de la operación hoy, convertido a dólares.
  let cash: Awaited<ReturnType<typeof loadOrderCashUsd>>;
  try {
    cash = await loadOrderCashUsd(admin, dealerId, orderId.data, today, configFromRow(settings).referenceExchangeRate);
  } catch {
    return { error: "No se pudo calcular el efectivo de la operación" };
  }
  if (!cash) return { error: "Esta operación no tiene cobros en efectivo" };

  const { error } = await admin.from("cash_transaction_reports").upsert(
    {
      dealer_id: dealerId,
      sale_order_id: orderId.data,
      status: decision.status,
      reported_on: decision.status === "sent" ? decision.reportedOn : null,
      reference: decision.status === "sent" ? decision.reference : null,
      note: decision.note,
      amount_usd: cash.usd,
      recorded_by: userId
    },
    { onConflict: "dealer_id,sale_order_id" }
  );
  if (error) return { error: "No se pudo guardar el registro del reporte" };

  await logAudit({
    action: existing ? "update" : "create",
    entity: "cash_transaction_report",
    entityId: orderId.data,
    dealerId,
    meta: { status: decision.status, amount_usd: cash.usd }
  });
  revalidatePath("/compliance");
  return { success: decision.status === "sent" ? "Reporte registrado como enviado" : "Operación marcada como no reportable" };
});

/**
 * Devuelve a «pendiente» una operación marcada como no reportable. Pide el motivo y deja en el historial lo que decía
 * el análisis y por qué se reabrió (Norma 02-2018, art. 33). Un reporte enviado no se reabre: se corrige.
 */
export const reopenCashReportAction = withPermission("compliance.cash_reports", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = z.uuid().safeParse(field(formData, "sale_order_id"));
  if (!orderId.success) return { error: "Operación inválida" };
  const parsedReason = parseReopenReason(field(formData, "reason"));
  if ("error" in parsedReason) return { error: parsedReason.error };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("reopen_cash_report", {
    p_dealer_id: dealerId,
    p_sale_order_id: orderId.data,
    p_user_id: userId,
    p_reason: parsedReason.reason
  });
  if (error) {
    if (error.code === "P0002") return { error: "La operación no tiene un registro" };
    if (error.code === "23514") return { error: "Un reporte enviado no se reabre: corrige sus datos" };
    return { error: "No se pudo reabrir la operación" };
  }

  await logAudit({
    action: "custom",
    entity: "cash_transaction_report",
    entityId: orderId.data,
    dealerId,
    meta: { event: "reopened", reason: parsedReason.reason }
  });
  revalidatePath("/compliance");
  return { success: "La operación volvió a quedar pendiente; el análisis anterior queda en el historial" };
});
