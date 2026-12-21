"use server";

import { revalidatePath } from "next/cache";
import { logAudit, requireActiveDealer } from "@autiva/auth";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { canApprovePayments, canConfigurePaymentPolicy } from "@/lib/permissions";
import { withPermission } from "@/lib/server-action";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function optionalUuid(formData: FormData, field: string): string | null {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw || raw === "__none") return null;
  return raw;
}

function optionalNumber(formData: FormData, field: string): number | null {
  const raw = String(formData.get(field) ?? "").trim();
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : NaN;
}

export async function updatePaymentApprovalPolicyAction(
  _prevState: unknown,
  formData: FormData
) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId || !canConfigurePaymentPolicy(session.profile.role)) {
    return { error: "Solo propietario o administrador pueden configurar la política de aprobación" };
  }

  const requireForManual = formData.get("require_for_manual_bank_expenses") === "on";
  const thresholdRaw = String(formData.get("min_amount_threshold") ?? "0").trim() || "0";
  const threshold = Number(thresholdRaw);
  if (!Number.isFinite(threshold) || threshold < 0) {
    return { error: "El monto mínimo debe ser cero o mayor" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("update_payment_approval_policy", {
    p_dealer_id: dealerId,
    p_actor_id: session.profile.id,
    p_require_for_manual_bank_expenses: requireForManual,
    p_min_amount_threshold: threshold
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "payment_approval_policy",
    entityId: dealerId,
    meta: { require_for_manual_bank_expenses: requireForManual, min_amount_threshold: threshold },
    dealerId
  });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: "Política de solicitudes de pago actualizada" };
}

export const createPaymentRequestAction = withPermission("finance.payment_requests", async (formData: FormData, dealerId: string, userId: string) => {
  const requestType = String(formData.get("request_type") ?? "").trim();
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const beneficiaryName = String(formData.get("beneficiary_name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const requestedPaymentDate = String(formData.get("requested_payment_date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  const preferredMethod = String(formData.get("preferred_method") ?? "transfer").trim() || "transfer";
  const exchangeRate = optionalNumber(formData, "exchange_rate");
  const supplierId = optionalUuid(formData, "supplier_id");
  const payableId = optionalUuid(formData, "payable_id");
  const docId = optionalUuid(formData, "supplier_tax_document_id");
  const itbisRetained = Number(formData.get("itbis_retained") ?? 0) || 0;
  const isrTypeRaw = String(formData.get("isr_retention_type") ?? "").trim();
  const isrRetentionType = isrTypeRaw && isrTypeRaw !== "__none" ? Number(isrTypeRaw) : null;
  const isrRetained = Number(formData.get("isr_retained") ?? 0) || 0;
  const conceptId = optionalUuid(formData, "concept_id");
  const counterpartyAccountId = optionalUuid(formData, "counterparty_account_id");

  if (!["payable", "cash_expense", "advance"].includes(requestType)) {
    return { error: "Tipo de solicitud inválido" };
  }
  if (!UUID_RE.test(bankAccountId)) return { error: "Selecciona una cuenta bancaria válida" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "El monto debe ser mayor que cero" };
  if (description.length < 3) return { error: "Indica una descripción de al menos tres caracteres" };
  if (!["transfer", "check"].includes(preferredMethod)) return { error: "Método preferido inválido" };
  if (exchangeRate !== null && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
    return { error: "Tasa de cambio inválida" };
  }
  if (requestType === "payable" && (!payableId || !UUID_RE.test(payableId))) {
    return { error: "Selecciona una cuenta por pagar válida" };
  }
  if (requestType === "advance" && (!supplierId || !UUID_RE.test(supplierId))) {
    return { error: "Selecciona un proveedor válido para el anticipo" };
  }
  if (requestType !== "payable" && beneficiaryName.length < 2) {
    return { error: "Indica el beneficiario de la solicitud" };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("create_payment_request", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_request_type: requestType,
    p_bank_account_id: bankAccountId,
    p_amount: amount,
    p_beneficiary_name: beneficiaryName,
    p_description: description,
    p_requested_payment_date: requestedPaymentDate,
    p_preferred_method: preferredMethod,
    p_exchange_rate: exchangeRate,
    p_supplier_id: supplierId,
    p_payable_id: payableId,
    p_supplier_tax_document_id: docId,
    p_itbis_retained: itbisRetained,
    p_isr_retention_type: isrRetentionType,
    p_isr_retained: isrRetained,
    p_concept_id: conceptId,
    p_counterparty_account_id: counterpartyAccountId
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "create",
    entity: "payment_request",
    entityId: data,
    meta: { request_type: requestType, amount, preferred_method: preferredMethod },
    dealerId
  });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: "Solicitud de pago registrada" };
});

export const validatePaymentRequestAction = withPermission("finance.validate_payment_requests", async (formData: FormData, dealerId: string, userId: string) => {
  const requestId = String(formData.get("request_id") ?? "").trim();
  if (!UUID_RE.test(requestId)) return { error: "Solicitud inválida" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("validate_payment_request", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_request_id: requestId
  });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "payment_request", entityId: requestId, meta: { status: "validated" }, dealerId });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: "Solicitud validada" };
});

export async function decidePaymentRequestAction(
  _prevState: unknown,
  formData: FormData
) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId || !canApprovePayments(session.profile.role)) {
    return { error: "Solo propietario, administrador o gerente pueden aprobar o rechazar solicitudes" };
  }

  const requestId = String(formData.get("request_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim() || null;

  if (!UUID_RE.test(requestId)) return { error: "Solicitud inválida" };
  if (decision !== "approved" && decision !== "rejected") return { error: "Decisión inválida" };
  if (decision === "rejected" && (!reason || reason.length < 5)) {
    return { error: "Indica un motivo de rechazo de al menos cinco caracteres" };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("decide_payment_request", {
    p_dealer_id: dealerId,
    p_actor_id: session.profile.id,
    p_request_id: requestId,
    p_decision: decision,
    p_reason: reason
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "payment_request",
    entityId: requestId,
    meta: { status: decision, reason },
    dealerId
  });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: decision === "approved" ? "Solicitud aprobada" : "Solicitud rechazada" };
}

export async function batchApprovePaymentRequestsAction(
  _prevState: unknown,
  formData: FormData
) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId || !canApprovePayments(session.profile.role)) {
    return { error: "Solo propietario, administrador o gerente pueden aprobar solicitudes masivamente" };
  }

  const ids = formData.getAll("request_ids").map((v) => String(v).trim()).filter((v) => UUID_RE.test(v));
  if (ids.length === 0) return { error: "Selecciona al menos una solicitud pendiente para aprobar" };

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("batch_approve_payment_requests", {
    p_dealer_id: dealerId,
    p_actor_id: session.profile.id,
    p_request_ids: ids
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "payment_request",
    entityId: ids[0],
    meta: { batch_approved_ids: ids, count: data },
    dealerId
  });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: `${data ?? ids.length} solicitudes aprobadas` };
}

export const cancelPaymentRequestAction = withPermission("finance.payment_requests", async (formData: FormData, dealerId: string, userId: string) => {
  const requestId = String(formData.get("request_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_RE.test(requestId)) return { error: "Solicitud inválida" };
  if (reason.length < 5) return { error: "Indica un motivo de cancelación de al menos cinco caracteres" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("cancel_payment_request", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_request_id: requestId,
    p_reason: reason
  });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "payment_request", entityId: requestId, meta: { status: "cancelled", reason }, dealerId });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  return { success: "Solicitud cancelada" };
});

export const executePaymentRequestAction = withPermission("finance.execute_payment_requests", async (formData: FormData, dealerId: string, userId: string) => {
  const requestId = String(formData.get("request_id") ?? "").trim();
  const method = String(formData.get("method") ?? "").trim();
  const paymentDate = String(formData.get("payment_date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  const bankAccountId = optionalUuid(formData, "bank_account_id");
  const reference = String(formData.get("reference") ?? "").trim() || null;
  const exchangeRate = optionalNumber(formData, "exchange_rate");

  if (!UUID_RE.test(requestId)) return { error: "Solicitud inválida" };
  if (method !== "transfer" && method !== "check") return { error: "Método de pago inválido" };
  if (method === "check" && !reference) return { error: "Indica el número de cheque en la referencia" };
  if (bankAccountId && !UUID_RE.test(bankAccountId)) return { error: "Cuenta bancaria inválida" };
  if (exchangeRate !== null && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
    return { error: "Tasa de cambio inválida" };
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("execute_payment_request", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_request_id: requestId,
    p_method: method,
    p_payment_date: paymentDate,
    p_bank_account_id: bankAccountId,
    p_reference: reference,
    p_exchange_rate: exchangeRate
  });
  if (error) {
    if (method === "check" && error.message.includes("transactions_bank_check_number_unique")) {
      return { error: `El cheque N.º ${reference} ya existe en esta cuenta (un cheque anulado conserva su número)` };
    }
    return { error: error.message };
  }

  await logAudit({
    action: "update",
    entity: "payment_request",
    entityId: requestId,
    meta: { status: "paid", method, reference, result: data },
    dealerId
  });
  revalidatePath("/finance/payment-requests");
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/impuestos/606");
  return { success: method === "check" ? "Cheque emitido desde la solicitud" : "Transferencia ejecutada desde la solicitud" };
});
