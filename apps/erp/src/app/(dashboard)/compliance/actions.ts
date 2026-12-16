"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { loadOrderCashUsd } from "@/lib/compliance-panel-data";
import { parseCashReportDecision } from "@/lib/compliance-panel";
import { configFromRow, todayInSantoDomingo } from "@/lib/kyc";

// Registro del Reporte de Transacciones en Efectivo (Norma 02-2018, art. 34). El sistema no envía nada a la UAF: el
// oficial hace el reporte por su cuenta y aquí deja constancia (fecha, acuse) o el motivo por el que no corresponde.
// La tabla solo se escribe desde el servidor.

function field(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  return typeof value === "string" ? value : null;
}

export const saveCashReportAction = withPermission("compliance", async (formData: FormData, dealerId: string, userId: string) => {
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

/** Devuelve a «pendiente» una operación marcada como no reportable. Un reporte enviado no se borra: se corrige. */
export const reopenCashReportAction = withPermission("compliance", async (formData: FormData, dealerId: string) => {
  const orderId = z.uuid().safeParse(field(formData, "sale_order_id"));
  if (!orderId.success) return { error: "Operación inválida" };

  const admin = createSupabaseAdminClient();
  const { data: record, error: readError } = await admin
    .from("cash_transaction_reports")
    .select("id, status")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId.data)
    .maybeSingle();
  if (readError) return { error: "No se pudo leer el registro" };
  if (!record) return { error: "La operación no tiene un registro" };
  if (record.status !== "not_required") return { error: "Un reporte enviado no se elimina: corrige sus datos" };

  const { error } = await admin.from("cash_transaction_reports").delete().eq("id", record.id).eq("dealer_id", dealerId);
  if (error) return { error: "No se pudo reabrir la operación" };

  await logAudit({ action: "delete", entity: "cash_transaction_report", entityId: orderId.data, dealerId, meta: { status: record.status } });
  revalidatePath("/compliance");
  return { success: "La operación volvió a quedar pendiente" };
});
