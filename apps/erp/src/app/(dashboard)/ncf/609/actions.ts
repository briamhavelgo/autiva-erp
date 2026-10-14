"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { isValidCountryCode, isValidDetailForType } from "@/lib/dgii-609-catalog";
import type { ActionResult } from "@/lib/use-toast-action";

const formText = (data: FormData, name: string) => {
  const value = data.get(name);
  return typeof value === "string" ? value.trim() : "";
};

const formNumber = (data: FormData, name: string) => {
  const value = formText(data, name);
  return value === "" ? Number.NaN : Number(value);
};

const validDate = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

type PaymentInput = {
  beneficiary_name: string;
  beneficiary_type: number;
  beneficiary_id: string;
  country_code: string;
  service_type: number;
  service_detail: number;
  related_party: boolean;
  document_number: string;
  document_date: string;
  currency: "DOP" | "USD";
  exchange_rate: number;
  amount: number;
  renta_presunta: number;
  isr_retained: number;
  isr_retained_at: string | null;
  notes: string | null;
};

function parsePayment(formData: FormData, requireAll: boolean): { error?: string; data?: PaymentInput } {
  const beneficiary_name = formText(formData, "beneficiary_name");
  const beneficiary_type = formNumber(formData, "beneficiary_type");
  const beneficiary_id = formText(formData, "beneficiary_id");
  const country_code = formText(formData, "country_code");
  const service_type = formNumber(formData, "service_type");
  const service_detail = formNumber(formData, "service_detail");
  const related_party = formText(formData, "related_party") === "on" || formText(formData, "related_party") === "true";
  const document_number = formText(formData, "document_number");
  const document_date = formText(formData, "document_date");
  const currency = formText(formData, "currency") === "USD" ? "USD" : "DOP";
  const exchange_rate = formNumber(formData, "exchange_rate");
  const amount = formNumber(formData, "amount");
  const renta_presunta = formText(formData, "renta_presunta") === "" ? 0 : formNumber(formData, "renta_presunta");
  const isr_retained = formText(formData, "isr_retained") === "" ? 0 : formNumber(formData, "isr_retained");
  const isr_retained_at = formText(formData, "isr_retained_at") || null;
  const notes = formText(formData, "notes") || null;

  if (requireAll && (!beneficiary_name || beneficiary_name.length > 115)) return { error: "Indica el nombre o razón social del beneficiario (máx. 115)" };
  if (beneficiary_type !== 1 && beneficiary_type !== 2) return { error: "Selecciona el tipo de identificación tributaria" };
  if (beneficiary_id.length < 4 || beneficiary_id.length > 20) return { error: "La ID tributaria debe tener entre 4 y 20 caracteres" };
  if (!isValidCountryCode(country_code)) return { error: "Selecciona el país de destino" };
  if (!Number.isInteger(service_type) || service_type < 1 || service_type > 8) return { error: "Selecciona el tipo de servicio" };
  if (!isValidDetailForType(service_type, service_detail)) return { error: "El detalle no corresponde al tipo de servicio" };
  if (!document_number || document_number.length > 30) return { error: "Indica el número de documento (máx. 30)" };
  if (!validDate(document_date)) return { error: "La fecha del documento no es válida" };
  if (!(exchange_rate > 0)) return { error: "La tasa de cambio debe ser mayor que cero" };
  if (!(amount > 0)) return { error: "El monto facturado debe ser mayor que cero" };
  if (!(renta_presunta >= 0)) return { error: "La renta presunta no puede ser negativa" };
  if (!(isr_retained >= 0)) return { error: "El ISR retenido no puede ser negativo" };
  if (isr_retained > 0 && !isr_retained_at) return { error: "Indica la fecha de retención del ISR" };
  if (isr_retained_at && !validDate(isr_retained_at)) return { error: "La fecha de retención del ISR no es válida" };

  return {
    data: {
      beneficiary_name,
      beneficiary_type,
      beneficiary_id,
      country_code,
      service_type,
      service_detail,
      related_party,
      document_number,
      document_date,
      currency,
      exchange_rate,
      amount,
      renta_presunta,
      isr_retained,
      isr_retained_at,
      notes
    }
  };
}

export const createForeignServicePaymentAction = withPermission("ncf", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = parsePayment(formData, true);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? "Datos inválidos" };

  const financePaymentId = formText(formData, "finance_payment_id") || null;
  if (financePaymentId) {
    const supabase = await createSupabaseServerClient();
    const { data: financePayment } = await supabase.from("payments").select("id, record_status").eq("id", financePaymentId).eq("dealer_id", dealerId).maybeSingle();
    if (!financePayment || financePayment.record_status !== "active") return { error: "El pago de Finanzas no está disponible" };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.from("foreign_service_payments").insert({
    dealer_id: dealerId,
    ...parsed.data,
    payment_id: financePaymentId,
    created_by: userId
  }).select("id").maybeSingle();
  if (error || !data) {
    if (error?.code === "23505") return { error: "Ese pago de Finanzas ya tiene un registro 609" };
    return { error: error?.message ?? "No se pudo registrar el pago al exterior" };
  }

  await logAudit({ action: "create", entity: "foreign_service_payment", entityId: data.id, meta: { country_code: parsed.data.country_code, service_type: parsed.data.service_type, amount: parsed.data.amount, payment_id: financePaymentId }, dealerId });
  revalidatePath("/ncf/609");
  return { success: "Pago al exterior registrado" };
});

export const updateForeignServicePaymentAction = withPermission("ncf", async (formData, dealerId, userId): Promise<ActionResult> => {
  const paymentId = formText(formData, "payment_id");
  if (!paymentId) return { error: "Pago no encontrado" };
  const parsed = parsePayment(formData, true);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase.from("foreign_service_payments").select("id").eq("id", paymentId).eq("dealer_id", dealerId).maybeSingle();
  if (!existing) return { error: "No se encontró el pago al exterior" };

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.from("foreign_service_payments")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", paymentId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar el pago al exterior" };

  await logAudit({ action: "update", entity: "foreign_service_payment", entityId: paymentId, meta: { actor: userId }, dealerId });
  revalidatePath("/ncf/609");
  return { success: "Pago al exterior actualizado" };
});

export const deleteForeignServicePaymentAction = withPermission("ncf", async (formData, dealerId): Promise<ActionResult> => {
  const paymentId = formText(formData, "payment_id");
  if (!paymentId) return { error: "Pago no encontrado" };

  const supabase = await createSupabaseServerClient();
  const { data: existing } = await supabase.from("foreign_service_payments").select("id, amount, beneficiary_name").eq("id", paymentId).eq("dealer_id", dealerId).maybeSingle();
  if (!existing) return { error: "No se encontró el pago al exterior" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.from("foreign_service_payments").delete().eq("id", paymentId).eq("dealer_id", dealerId);
  if (error) return { error: "No se pudo eliminar el pago al exterior" };

  await logAudit({ action: "delete", entity: "foreign_service_payment", entityId: paymentId, meta: { beneficiary_name: existing.beneficiary_name, amount: existing.amount }, dealerId });
  revalidatePath("/ncf/609");
  return { success: "Pago al exterior eliminado" };
});
