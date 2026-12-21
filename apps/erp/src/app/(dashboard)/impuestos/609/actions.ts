"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { isValidCountryCode, isValidDetailForType } from "@/lib/dgii-609-catalog";
import { canMutateForeignServicePayment, validateForeignPaymentCurrencyRate } from "@/lib/foreign-payments-609";
import { dateKeyInSantoDomingo } from "@/lib/tax-date";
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
  isr_retention_type: number | null;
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
  const rawCurrency = formText(formData, "currency");
  if (rawCurrency !== "DOP" && rawCurrency !== "USD") return { error: "Selecciona DOP o USD como moneda" };
  const currency = rawCurrency;
  const exchange_rate = formNumber(formData, "exchange_rate");
  const amount = formNumber(formData, "amount");
  const renta_presunta = formText(formData, "renta_presunta") === "" ? 0 : formNumber(formData, "renta_presunta");
  const isr_retention_type = formText(formData, "isr_retention_type") === "" ? null : formNumber(formData, "isr_retention_type");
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
  const currencyRateError = validateForeignPaymentCurrencyRate(currency, exchange_rate);
  if (currencyRateError) return { error: currencyRateError };
  if (!(amount > 0)) return { error: "El monto facturado debe ser mayor que cero" };
  if (!(renta_presunta >= 0)) return { error: "La renta presunta no puede ser negativa" };
  if (!(isr_retained >= 0)) return { error: "El ISR retenido no puede ser negativo" };
  if (isr_retention_type !== null && (!Number.isInteger(isr_retention_type) || isr_retention_type < 1 || isr_retention_type > 9)) return { error: "Selecciona un tipo de retención ISR válido" };
  if (isr_retained > 0 && isr_retention_type === null) return { error: "Selecciona el tipo de retención ISR" };
  if (isr_retained === 0 && isr_retention_type !== null) return { error: "Indica el ISR retenido o deja el tipo de retención vacío" };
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
      isr_retention_type,
      isr_retained,
      isr_retained_at,
      notes
    }
  };
}

export const createForeignServicePaymentAction = withPermission("ncf.foreign_payments", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = parsePayment(formData, true);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? "Datos inválidos" };

  const financePaymentId = formText(formData, "finance_payment_id") || null;
  if (financePaymentId) {
    const supabase = await createSupabaseServerClient();
    const { data: financePayment } = await supabase.from("payments")
      .select("id, record_status, payables!payments_payable_id_fkey(is_609_reportable, suppliers(is_foreign))")
      .eq("id", financePaymentId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!financePayment || financePayment.record_status !== "active") return { error: "El pago de Finanzas no está disponible" };
    if (!financePayment.payables?.is_609_reportable || !financePayment.payables.suppliers?.is_foreign) {
      return { error: "El pago no está clasificado como servicio del exterior sujeto al 609" };
    }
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
  revalidatePath("/impuestos/609");
  return { success: "Pago al exterior registrado" };
});

export const updateForeignServicePaymentAction = withPermission("ncf.foreign_payments", async (formData, dealerId, userId): Promise<ActionResult> => {
  const paymentId = formText(formData, "payment_id");
  if (!paymentId) return { error: "Pago no encontrado" };
  const parsed = parsePayment(formData, true);
  if (parsed.error || !parsed.data) return { error: parsed.error ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("foreign_service_payments")
    .select("id, payment_id")
    .eq("id", paymentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "No se encontró el pago al exterior" };
  const b17Lookup = existing.payment_id
    ? await supabase.from("supplier_tax_documents")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("b17_payment_id", existing.payment_id)
      .maybeSingle()
    : null;
  if (b17Lookup?.error) return { error: "No se pudo verificar el expediente B17 vinculado" };
  if (!canMutateForeignServicePayment(Boolean(b17Lookup?.data))) {
    return { error: "El registro 609 está bloqueado porque ya tiene un B17 emitido" };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.from("foreign_service_payments")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", paymentId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar el pago al exterior" };

  await logAudit({ action: "update", entity: "foreign_service_payment", entityId: paymentId, meta: { actor: userId }, dealerId });
  revalidatePath("/impuestos/609");
  return { success: "Pago al exterior actualizado" };
});

export const issueB17FromForeignPaymentAction = withPermission("ncf.foreign_payments", async (formData, dealerId): Promise<ActionResult> => {
  const financePaymentId = formText(formData, "finance_payment_id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(financePaymentId)) {
    return { error: "Pago de Finanzas inválido" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: linkedPayment, error: linkedPaymentError } = await supabase.from("foreign_service_payments")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("payment_id", financePaymentId)
    .maybeSingle();
  if (linkedPaymentError) return { error: "No se pudo verificar el registro 609 vinculado" };
  if (!linkedPayment) return { error: "Completa el registro 609 antes de emitir el B17" };

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.rpc("issue_b17_from_foreign_payment", { p_payment_id: financePaymentId });
  if (error) return { error: error.message };

  const result = data && typeof data === "object" && !Array.isArray(data) ? data : null;
  if (
    !result ||
    !("document_id" in result) || typeof result.document_id !== "string" || !result.document_id.trim() ||
    !("ncf" in result) || typeof result.ncf !== "string" || !result.ncf.trim()
  ) {
    return { error: "La emisión B17 no devolvió una confirmación válida; verifica el expediente antes de reintentar" };
  }
  const documentId = result.document_id;
  const ncf = result.ncf;
  await logAudit({ action: "custom", entity: "supplier_tax_document", entityId: documentId, meta: { event: "b17_issue_confirmed", payment_id: financePaymentId, ncf }, dealerId });
  revalidatePath("/impuestos/609");
  revalidatePath("/impuestos/606");
  return { success: `Comprobante B17 ${ncf} emitido` };
});

const b17SequenceSchema = z.object({
  rangeStart: z.coerce.number().int().min(1).max(99_999_999),
  rangeEnd: z.coerce.number().int().min(1).max(99_999_999),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  approvalReference: z.string().trim().min(1).max(120),
  enabled: z.boolean()
}).refine((value) => value.rangeEnd >= value.rangeStart, { message: "El final del rango debe ser mayor o igual al inicio" });

export const saveB17SequenceAction = withPermission("settings.issuer", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = b17SequenceSchema.safeParse({
    rangeStart: formData.get("range_start"),
    rangeEnd: formData.get("range_end"),
    validUntil: formText(formData, "valid_until"),
    approvalReference: formText(formData, "approval_reference"),
    enabled: formData.get("enabled") === "on"
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Rango B17 inválido" };
  const expiration = new Date(`${parsed.data.validUntil}T00:00:00.000Z`);
  if (Number.isNaN(expiration.getTime()) || expiration.toISOString().slice(0, 10) !== parsed.data.validUntil) {
    return { error: "La fecha de vigencia del rango B17 no es válida" };
  }
  if (parsed.data.enabled && parsed.data.validUntil < dateKeyInSantoDomingo(new Date())) {
    return { error: "El rango B17 vencido no se puede habilitar" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("b17_sequences")
    .select("id, range_start, current, evidence_file_path")
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (existing && parsed.data.rangeEnd < Math.max(Number(existing.range_start), Number(existing.current))) {
    return { error: "El final del rango no puede quedar por debajo del último B17 asignado" };
  }

  const rawEvidence = formData.get("evidence_file");
  const evidenceFile = rawEvidence instanceof File && rawEvidence.size > 0 ? rawEvidence : null;
  if (evidenceFile && (evidenceFile.size > 10 * 1024 * 1024 || evidenceFile.type !== "application/pdf")) {
    return { error: "Adjunta un PDF de aprobación DGII de hasta 10 MB" };
  }
  if (parsed.data.enabled && !evidenceFile && !existing?.evidence_file_path) {
    return { error: "Adjunta la autorización DGII antes de habilitar la secuencia B17" };
  }

  const adminSupabase = createSupabaseAdminClient();
  let evidencePath = existing?.evidence_file_path ?? null;
  if (evidenceFile) {
    const content = new Uint8Array(await evidenceFile.arrayBuffer());
    if (new TextDecoder().decode(content.subarray(0, 5)) !== "%PDF-") {
      return { error: "El archivo no parece ser un PDF válido" };
    }
    const path = `${dealerId}/b17/${randomUUID()}.pdf`;
    const { data: uploaded, error: uploadError } = await adminSupabase.storage
      .from("tax-documents")
      .upload(path, content, { contentType: "application/pdf", upsert: false });
    if (uploadError || !uploaded) return { error: uploadError?.message ?? "No se pudo guardar la autorización DGII" };
    evidencePath = uploaded.path;
  }

  const payload = {
    dealer_id: dealerId,
    range_end: parsed.data.rangeEnd,
    valid_until: parsed.data.validUntil,
    approval_reference: parsed.data.approvalReference,
    evidence_file_path: evidencePath,
    enabled: parsed.data.enabled,
    created_by: userId
  };
  const result = existing
    ? await supabase.from("b17_sequences").update(payload).eq("id", existing.id).select("id").maybeSingle()
    : await supabase.from("b17_sequences").insert({ ...payload, range_start: parsed.data.rangeStart }).select("id").maybeSingle();
  if (result.error || !result.data) {
    if (evidenceFile && evidencePath) await adminSupabase.storage.from("tax-documents").remove([evidencePath]);
    return { error: result.error?.message ?? "El rango B17 cambió mientras lo guardabas; vuelve a cargar la página" };
  }

  await logAudit({ action: existing ? "update" : "create", entity: "b17_sequence", entityId: result.data.id, meta: { range_end: parsed.data.rangeEnd, valid_until: parsed.data.validUntil, enabled: parsed.data.enabled, evidence_uploaded: Boolean(evidenceFile) }, dealerId });
  revalidatePath("/impuestos/609");
  return { success: "Rango B17 guardado" };
});

export const deleteForeignServicePaymentAction = withPermission("ncf.foreign_payments", async (formData, dealerId): Promise<ActionResult> => {
  const paymentId = formText(formData, "payment_id");
  if (!paymentId) return { error: "Pago no encontrado" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase.from("foreign_service_payments")
    .select("id, amount, beneficiary_name, payment_id")
    .eq("id", paymentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!existing) return { error: "No se encontró el pago al exterior" };
  const b17Lookup = existing.payment_id
    ? await supabase.from("supplier_tax_documents")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("b17_payment_id", existing.payment_id)
      .maybeSingle()
    : null;
  if (b17Lookup?.error) return { error: "No se pudo verificar el expediente B17 vinculado" };
  if (!canMutateForeignServicePayment(Boolean(b17Lookup?.data))) {
    return { error: "El registro 609 está bloqueado porque ya tiene un B17 emitido" };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.from("foreign_service_payments").delete().eq("id", paymentId).eq("dealer_id", dealerId);
  if (error) return { error: "No se pudo eliminar el pago al exterior" };

  await logAudit({ action: "delete", entity: "foreign_service_payment", entityId: paymentId, meta: { beneficiary_name: existing.beneficiary_name, amount: existing.amount }, dealerId });
  revalidatePath("/impuestos/609");
  return { success: "Pago al exterior eliminado" };
});

export const markPayable609ReportableAction = withPermission("ncf.foreign_payments", async (formData, dealerId, userId): Promise<ActionResult> => {
  const payableId = formText(formData, "payable_id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payableId)) {
    return { error: "CxP inválida" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: payable, error } = await supabase
    .from("payables")
    .select("id, status, is_609_reportable, suppliers!payables_supplier_id_fkey(is_foreign)")
    .eq("id", payableId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error) return { error: "No se pudo leer la CxP" };
  if (!payable) return { error: "No se encontró la CxP" };
  if (payable.status === "cancelled") return { error: "La CxP está anulada" };
  if (!payable.suppliers?.is_foreign) return { error: "El proveedor no es extranjero" };
  if (payable.is_609_reportable) return { success: "La CxP ya está marcada para 609" };

  const adminSupabase = createSupabaseAdminClient();
  const { data: updated, error: updateError } = await adminSupabase
    .from("payables")
    .update({ is_609_reportable: true })
    .eq("id", payableId)
    .eq("dealer_id", dealerId)
    .eq("is_609_reportable", false)
    .select("id")
    .maybeSingle();
  if (updateError) return { error: updateError.message };
  if (!updated) return { error: "No se pudo marcar la CxP; recarga e intenta de nuevo" };

  await logAudit({ action: "update", entity: "payable", entityId: payableId, meta: { event: "mark_609_reportable", actor: userId }, dealerId });
  revalidatePath("/impuestos/609");
  revalidatePath("/finance");
  return { success: "CxP marcada para 609" };
});
