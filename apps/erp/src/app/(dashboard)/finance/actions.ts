"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { BANK_CHARGE_TYPES, isBankChargeType } from "@/lib/bank-charges";
import { payableErrorMessage } from "@/lib/payable-edit";
import { installmentSettlement } from "@/lib/receivable-installments";
import { receiptDestination, receiptErrorMessage } from "@/lib/receivable-receipt";
import { isValidMonetaryAmount, MAX_RECEIPT_LINES, parseMonetaryInput } from "@/lib/receivable-receipt-lines";
import { receiptLineId } from "@/lib/receivable-receipt-ids";
import { parseSupplierPayment, supplierPaymentErrorMessage } from "@/lib/supplier-payment";
import { batchPaymentId } from "@/lib/supplier-payment-batch-ids";
import { batchTotals, buildBatchRpcLines, parseSupplierPaymentBatch } from "@/lib/supplier-payment-batch";
import { parseTransactionSource } from "@/lib/transaction-source";
import { advanceErrorMessage, parseAdvanceApplication, parseSupplierAdvance } from "@/lib/supplier-advance";
import { parseCreditNoteApplication, creditNoteErrorMessage } from "@/lib/supplier-credit-note";
import { commissionErrorMessage, parseCommissionPayment, todayInDealerZone } from "@/lib/commission-payment";
import { accountingFailureMessage, accountingFailureReason } from "@/lib/journal-query";

function isValidDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function rpcErrorMessage(message: string) {
  if (message.startsWith("Only the server finance flow")) return "La operación no pudo validarse desde el flujo financiero autorizado.";
  return message;
}

function optionalAccountId(formData: FormData, field: string) {
  const value = String(formData.get(field) ?? "").trim();
  return value && value !== "__none" ? value : null;
}

export const createBankAccountAction = withPermission("finance.bank_accounts", async (formData: FormData, dealerId: string) => {
  const bankName = String(formData.get("bank_name") ?? "");
  if (bankName.trim().length < 2) return { error: "Banco requerido" };
  const accountType = String(formData.get("account_type") ?? "checking");
  if (!["checking", "savings", "other"].includes(accountType)) return { error: "Tipo de cuenta inválido" };
  const openingBalance = String(formData.get("opening_balance") ?? "").trim();
  if (openingBalance && !/^-?\d+(?:\.\d{1,2})?$/.test(openingBalance)) {
    return { error: "El saldo inicial debe ser un importe válido con hasta dos decimales" };
  }
  const openingBalanceCents = openingBalance ? Math.round(Number(openingBalance) * 100) : 0;
  if (!Number.isSafeInteger(openingBalanceCents)) return { error: "El saldo inicial debe ser un importe válido con hasta dos decimales" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bank_accounts")
    .insert({
      dealer_id: dealerId,
      name: bankName,
      holder_name: String(formData.get("holder_name") ?? "").trim() || null,
      account_type: accountType,
      account_no: String(formData.get("account_number") ?? "").trim() || null,
      accounting_account_id: optionalAccountId(formData, "accounting_account_id"),
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      opening_balance_cents: openingBalanceCents,
      balance: openingBalanceCents / 100
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "bank_account", entityId: data.id, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta bancaria creada" };
});

export const updateBankAccountAction = withPermission("finance.bank_accounts", async (formData: FormData, dealerId: string) => {
  const accountId = String(formData.get("account_id") ?? "");
  const bankName = String(formData.get("bank_name") ?? "").trim();
  const accountType = String(formData.get("account_type") ?? "checking");
  if (!accountId) return { error: "Cuenta bancaria no encontrada" };
  if (bankName.length < 2) return { error: "Banco requerido" };
  if (!["checking", "savings", "other"].includes(accountType)) return { error: "Tipo de cuenta inválido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bank_accounts")
    .update({
      name: bankName,
      holder_name: String(formData.get("holder_name") ?? "").trim() || null,
      account_type: accountType,
      account_no: String(formData.get("account_number") ?? "").trim() || null,
      accounting_account_id: optionalAccountId(formData, "accounting_account_id"),
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      is_active: formData.get("is_active") === "on"
    })
    .eq("id", accountId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar la cuenta bancaria" };
  await logAudit({ action: "update", entity: "bank_account", entityId: accountId, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta bancaria actualizada" };
});

export const createTransactionAction = withPermission("finance.transactions", async (formData: FormData, dealerId: string, userId: string) => {
  const source = parseTransactionSource(String(formData.get("source") ?? ""));
  if (!source) return { error: "Selecciona la cuenta o caja del movimiento" };
  const type = String(formData.get("type") ?? "");
  if (type !== "income" && type !== "expense") return { error: "Selecciona si el movimiento es un ingreso o un egreso" };
  const documentKind = String(formData.get("document_kind") ?? "standard").trim() || "standard";
  if (!["standard", "bank_charge", "bank_credit", "check", "transfer"].includes(documentKind)) {
    return { error: "Clase de documento financiero inválida" };
  }
  if (documentKind !== "standard" && source.kind !== "bank") {
    return {
      error: documentKind === "check" || documentKind === "transfer"
        ? "Los cheques y las transferencias solo aplican a cuentas bancarias"
        : "Los cargos y créditos bancarios solo aplican a cuentas bancarias"
    };
  }
  const isCheckOrTransfer = documentKind === "check" || documentKind === "transfer";
  if (isCheckOrTransfer && type !== "expense") {
    return { error: "Un cheque o una transferencia debe registrarse como egreso" };
  }
  const documentNumber = String(formData.get("document_number") ?? "").trim().slice(0, 100) || null;
  const counterpartyName = String(formData.get("counterparty") ?? "").trim().slice(0, 120) || null;
  if (documentKind === "check" && !documentNumber) return { error: "Indica el número del cheque" };
  if (isCheckOrTransfer && !counterpartyName) return { error: "Indica el beneficiario" };
  if (documentKind === "bank_charge" && type !== "expense") {
    return { error: "Un cargo bancario debe registrarse como egreso" };
  }
  if (documentKind === "bank_credit" && type !== "income") {
    return { error: "Un crédito bancario debe registrarse como ingreso" };
  }
  const ncf = String(formData.get("ncf") ?? "").trim().toUpperCase() || null;
  if (ncf && (ncf.length < 8 || ncf.length > 30)) {
    return { error: "El NCF debe tener entre 8 y 30 caracteres" };
  }
  const rawChargeType = String(formData.get("bank_charge_type") ?? "").trim() || null;
  if (rawChargeType && documentKind !== "bank_charge") {
    return { error: "El tipo de cargo solo aplica a cargos bancarios" };
  }
  if (rawChargeType && !isBankChargeType(rawChargeType)) {
    return { error: "Tipo de cargo bancario inválido" };
  }
  const bankChargeType = documentKind === "bank_charge" ? rawChargeType : null;
  const rawLinkedId = String(formData.get("linked_transaction_id") ?? "").trim() || null;
  if (rawLinkedId && documentKind !== "bank_charge") {
    return { error: "El enlace a cheque o transferencia solo aplica a cargos bancarios" };
  }
  const linkedTransactionId = documentKind === "bank_charge" ? rawLinkedId : null;
  const amount = Number(formData.get("amount") ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Monto inválido" };
  const date = String(formData.get("date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  if (!isValidDate(date)) return { error: "La fecha del movimiento no es válida" };

  const supabase = await createSupabaseServerClient();
  let currency: string;

  if (source.kind === "bank") {
    const { data, error } = await supabase
      .from("bank_accounts")
      .select("currency, is_active")
      .eq("id", source.id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (error || !data) return { error: "La cuenta bancaria no existe" };
    if (!data.is_active) return { error: "La cuenta bancaria está inactiva" };
    currency = data.currency;
  } else {
    const { data, error } = await supabase
      .from("cash_boxes")
      .select("currency, is_active, open_at, closed_at")
      .eq("id", source.id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (error || !data) return { error: "La caja no existe" };
    if (!data.is_active) return { error: "La caja está inactiva" };
    if (!data.open_at || data.closed_at) return { error: "La caja está cerrada; ábrela antes de registrar movimientos" };
    currency = data.currency;
  }

  // El selector envía "__none" cuando no hay concepto: no es un id (ver optionalAccountId).
  const conceptId = optionalAccountId(formData, "conceptId") ?? "";
  let conceptAccountId: string | null = null;
  let conceptName = "";
  if (conceptId) {
    const { data: concept, error: conceptError } = await supabase
      .from("transaction_concepts")
      .select("id, dealer_id, name, scope, direction, is_active, account_id")
      .eq("id", conceptId)
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .maybeSingle();
    const scope = source.kind === "bank" ? "banco" : "caja";
    const compatibleScope = concept?.scope === scope || (type === "expense" && concept?.scope === "gasto");
    const compatibleDirection = concept?.direction === (type === "income" ? "entrada" : "salida");
    if (conceptError || !concept || concept.dealer_id !== dealerId || !concept.is_active || !compatibleScope || !compatibleDirection) {
      return { error: "El concepto seleccionado no es válido para este movimiento" };
    }
    conceptAccountId = concept.account_id;
    conceptName = concept.name;
  }

  // Un concepto con cuenta manda sobre la contrapartida; uno sin cuenta usa la que se eligió en el formulario.
  const counterpartyAccountId = conceptId && conceptAccountId ? null : optionalAccountId(formData, "counterparty_account_id");
  const postingAccountId = conceptAccountId ?? counterpartyAccountId;
  const rateValue = String(formData.get("exchange_rate") ?? "").trim();
  const exchangeRate = rateValue ? Number(rateValue) : null;
  if (exchangeRate !== null && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) {
    return { error: "La tasa de cambio debe ser mayor que cero" };
  }
  // Un movimiento en USD solo se contabiliza con la tasa DOP por USD del día: se pide antes de guardar.
  if (currency === "USD" && exchangeRate === null) {
    return { error: "Indica la tasa DOP por USD: el asiento de un movimiento en dólares se convierte a pesos con ella." };
  }
  let effectivePostingAccountId = postingAccountId;
  if (!effectivePostingAccountId && bankChargeType) {
    const { data: typeAccount } = await supabase
      .from("bank_charge_type_accounts")
      .select("accounting_account_id")
      .eq("dealer_id", dealerId)
      .eq("charge_type", bankChargeType)
      .maybeSingle();
    if (typeAccount?.accounting_account_id) {
      effectivePostingAccountId = typeAccount.accounting_account_id;
    }
  }

  const { data, error } = await supabase
    .from("transactions")
    .insert({
      dealer_id: dealerId,
      bank_account_id: source.kind === "bank" ? source.id : null,
      cash_box_id: source.kind === "cash" ? source.id : null,
      type,
      amount,
      currency: currency as "DOP" | "USD",
      counterparty: counterpartyName,
      cost_center_id: String(formData.get("cost_center_id") ?? "") || null,
      counterparty_account_id: counterpartyAccountId,
      ...(documentKind !== "standard" ? { document_kind: documentKind } : {}),
      ...(documentKind === "transfer" ? {
        beneficiary_bank: String(formData.get("beneficiary_bank") ?? "").trim().slice(0, 120) || null,
        beneficiary_account: String(formData.get("beneficiary_account") ?? "").trim().slice(0, 60) || null
      } : {}),
      ...(bankChargeType ? { bank_charge_type: bankChargeType } : {}),
      ...(linkedTransactionId ? { linked_transaction_id: linkedTransactionId } : {}),
      ...(ncf ? { ncf } : {}),
      ...(conceptId ? { concept_id: conceptId } : {}),
      document_number: documentNumber,
      reference: String(formData.get("reference") ?? "").trim().slice(0, 200) || null,
      exchange_rate: exchangeRate,
      origin_type: "manual",
      note: String(formData.get("note") ?? "").trim().slice(0, 500) || null,
      date,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505" && documentKind === "check") {
      return { error: `El cheque N.º ${documentNumber} ya existe en esta cuenta (un cheque anulado conserva su número)` };
    }
    return { error: error.message };
  }
  await logAudit({ action: "create", entity: "transaction", entityId: data.id, dealerId });
  revalidatePath("/finance");
  if (isCheckOrTransfer) revalidatePath("/finance/documents");
  if (documentKind === "bank_charge" || isCheckOrTransfer) revalidatePath("/finance/charges");
  if (source.kind === "cash") revalidatePath(`/finance/cash-boxes/${source.id}`);
  if (effectivePostingAccountId) {
    const adminSupabase = createSupabaseAdminClient();
    const { error: postingError } = await adminSupabase.rpc("post_manual_transaction", {
      p_transaction_id: data.id,
      p_counterparty_account_id: effectivePostingAccountId,
      ...(currency === "USD" ? { p_exchange_rate: exchangeRate } : {})
    });
    if (postingError) {
      const postingReason = accountingFailureMessage(accountingFailureReason(postingError.message));
      return {
        success: `Movimiento guardado sin asiento: ${postingReason} No es necesario volver a registrarlo; contabilízalo desde «Sin asiento» cuando lo resuelvas.`,
        transactionId: data.id,
        posted: false,
        postingReason
      };
    }
  }
  if (conceptId && !effectivePostingAccountId) {
    return {
      success: `Movimiento guardado sin asiento: el concepto «${conceptName}» no tiene cuenta contable. Asígnale una en Contabilidad → Conceptos contables y contabiliza el movimiento desde «Sin asiento». No es necesario volver a registrarlo.`,
      transactionId: data.id,
      posted: false,
      postingReason: "El concepto seleccionado aún no tiene cuenta contable asignada"
    };
  }
  return conceptId
    ? { success: "Movimiento registrado", transactionId: data.id, posted: true }
    : { success: "Movimiento registrado", transactionId: data.id };
});

export const createCashBoxAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string, userId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Nombre de caja requerido" };
  const balance = Number(formData.get("balance") ?? 0);
  if (!Number.isFinite(balance) || balance < 0) return { error: "El saldo inicial no es válido" };
  const branchIdRaw = String(formData.get("branch_id") ?? "").trim();
  const branchId = !branchIdRaw || branchIdRaw === "__none" ? null : branchIdRaw;
  const currency = String(formData.get("currency") ?? "DOP");

  const supabase = await createSupabaseServerClient();
  if (branchId) {
    const { data: branch } = await supabase.from("branches").select("id").eq("id", branchId).eq("dealer_id", dealerId).maybeSingle();
    if (!branch) return { error: "Sucursal no válida" };
  }
  const { data: existing } = await supabase
    .from("cash_boxes")
    .select("id")
    .eq("dealer_id", dealerId)
    .ilike("name", name)
    .maybeSingle();
  if (existing) return { error: "Ya existe una caja con ese nombre" };

  const { data, error } = await supabase
    .from("cash_boxes")
    .insert({
      dealer_id: dealerId,
      name,
      branch_id: branchId,
      currency: currency as "DOP" | "USD",
      accounting_account_id: optionalAccountId(formData, "accounting_account_id"),
      adjustment_account_id: optionalAccountId(formData, "adjustment_account_id"),
      balance,
      opening_balance: balance,
      is_active: true,
      open_at: new Date().toISOString(),
      opened_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "cash_box", entityId: data.id, dealerId });
  revalidatePath("/finance");
  return { success: "Caja creada y abierta" };
});

export const openCashBoxAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string, userId: string) => {
  const cashBoxId = String(formData.get("cash_box_id") ?? "");
  if (!cashBoxId) return { error: "Caja requerida" };
  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("open_cash_box", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_cash_box_id: cashBoxId
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "cash_box", entityId: cashBoxId, meta: { to: "open" }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/cash-boxes/${cashBoxId}`);
  return { success: "Caja abierta" };
});

export const closeCashBoxAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string, userId: string) => {
  const cashBoxId = String(formData.get("cash_box_id") ?? "");
  const counted = Number(formData.get("counted_balance") ?? -1);
  if (!cashBoxId) return { error: "Caja requerida" };
  if (!Number.isFinite(counted) || counted < 0) return { error: "El efectivo contado no es válido" };
  const notes = String(formData.get("notes") ?? "").trim().slice(0, 500) || null;

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.rpc("close_cash_box", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_cash_box_id: cashBoxId,
    p_counted_balance: counted,
    p_notes: notes
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "cash_box", entityId: cashBoxId, meta: { to: "closed", counted, difference: data }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/cash-boxes/${cashBoxId}`);
  const result = (typeof data === "object" && data !== null ? data : { difference: Number(data ?? 0), adjustment_posted: false, adjustment_pending_reason: null }) as {
    difference?: number;
    adjustment_posted?: boolean;
    adjustment_pending_reason?: string | null;
  };
  const difference = Number(result.difference ?? 0);
  if (difference === 0) return { success: "Caja cerrada sin diferencia" };
  const diffLabel = `${difference > 0 ? "sobrante" : "faltante"} de ${Math.abs(difference).toFixed(2)}`;
  if (result.adjustment_posted) {
    return { success: `Arqueo guardado y ajuste contabilizado (${diffLabel})` };
  }
  return { success: `Arqueo guardado; ajuste pendiente por falta de cuenta de ajuste o período abierto (${diffLabel})` };
});

export const updateCashBoxAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string) => {
  const cashBoxId = String(formData.get("cash_box_id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const branchIdRaw = String(formData.get("branch_id") ?? "").trim();
  const branchId = !branchIdRaw || branchIdRaw === "__none" ? null : branchIdRaw;
  if (!cashBoxId) return { error: "Caja requerida" };
  if (name.length < 2) return { error: "Nombre de caja requerido" };

  const supabase = await createSupabaseServerClient();
  if (branchId) {
    const { data: branch } = await supabase.from("branches").select("id").eq("id", branchId).eq("dealer_id", dealerId).maybeSingle();
    if (!branch) return { error: "Sucursal no válida" };
  }
  const { data: duplicate } = await supabase
    .from("cash_boxes")
    .select("id")
    .eq("dealer_id", dealerId)
    .ilike("name", name)
    .neq("id", cashBoxId)
    .maybeSingle();
  if (duplicate) return { error: "Ya existe una caja con ese nombre" };

  const { data, error } = await supabase
    .from("cash_boxes")
  .update({
    name,
    branch_id: branchId,
    accounting_account_id: optionalAccountId(formData, "accounting_account_id"),
    adjustment_account_id: optionalAccountId(formData, "adjustment_account_id")
  })
    .eq("id", cashBoxId)
    .eq("dealer_id", dealerId)
    .select("id");
  if (error) return { error: rpcErrorMessage(error.message) };
  if (!data || data.length === 0) return { error: "La caja no existe" };
  await logAudit({ action: "update", entity: "cash_box", entityId: cashBoxId, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/cash-boxes/${cashBoxId}`);
  return { success: "Caja actualizada" };
});

export const toggleCashBoxActiveAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string) => {
  const cashBoxId = String(formData.get("cash_box_id") ?? "");
  const isActive = String(formData.get("is_active") ?? "") === "true";
  if (!cashBoxId) return { error: "Caja requerida" };

  const supabase = await createSupabaseServerClient();
  const { data: box, error: boxError } = await supabase
    .from("cash_boxes")
    .select("open_at, closed_at")
    .eq("id", cashBoxId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (boxError || !box) return { error: "La caja no existe" };
  if (!isActive && box.open_at && !box.closed_at) return { error: "Cierra la caja antes de desactivarla" };

  const { error } = await supabase
    .from("cash_boxes")
    .update({ is_active: isActive })
    .eq("id", cashBoxId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "cash_box", entityId: cashBoxId, meta: { is_active: isActive }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/cash-boxes/${cashBoxId}`);
  return { success: isActive ? "Caja activada" : "Caja desactivada" };
});

export const voidTransactionAction = withPermission("finance.transactions", async (formData: FormData, dealerId: string, userId: string) => {
  const transactionId = String(formData.get("transaction_id") ?? "");
  if (!transactionId) return { error: "Movimiento requerido" };

  const adminSupabase = createSupabaseAdminClient();
  const { data: transaction, error: transactionError } = await adminSupabase
    .from("transactions")
    .select("origin_type")
    .eq("id", transactionId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (transactionError || !transaction) return { error: "El movimiento no existe para este concesionario" };
  if (transaction.origin_type === "automatic" || transaction.origin_type === "transfer_leg") {
    return { error: "Este movimiento autom\u00e1tico se anula desde su operaci\u00f3n de origen" };
  }
  const reason = String(formData.get("reason") ?? "").trim();
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const { error } = await adminSupabase.rpc("void_transaction", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_transaction_id: transactionId,
    p_reason: reason
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "transaction", entityId: transactionId, meta: { to: "voided", reason }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/movements/${transactionId}`);
  revalidatePath("/finance/documents");
  revalidatePath("/accounting/bank-reconciliation");
  return { success: "Movimiento anulado" };
});

export const deliverCheckAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const transactionId = String(formData.get("transaction_id") ?? "").trim();
  if (!transactionId) return { error: "Cheque requerido" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("deliver_bank_check", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_transaction_id: transactionId
  });
  if (error) return { error: rpcErrorMessage(error.message) };
  await logAudit({ action: "update", entity: "transaction", entityId: transactionId, meta: { to: "delivered" }, dealerId });
  revalidatePath("/finance/documents");
  revalidatePath(`/finance/movements/${transactionId}`);
  return { success: "Cheque marcado como entregado" };
});

export const transferFundsAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string, userId: string) => {
  const from = parseTransactionSource(String(formData.get("from") ?? ""));
  const to = parseTransactionSource(String(formData.get("to") ?? ""));
  const amount = Number(formData.get("amount") ?? 0);
  const date = String(formData.get("date") ?? "").trim() || new Date().toISOString().slice(0, 10);
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;
  const exchangeRateValue = String(formData.get("exchange_rate") ?? "").trim();
  const exchangeRate = exchangeRateValue ? Number(exchangeRateValue) : null;
  if (!from || !to) return { error: "Selecciona el origen y el destino" };
  if (from.kind === to.kind && from.id === to.id) return { error: "El origen y el destino deben ser diferentes" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Monto inválido" };
  if (!isValidDate(date)) return { error: "La fecha de la transferencia no es válida" };
  if (exchangeRate !== null && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) return { error: "La tasa de cambio debe ser mayor que cero" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("transfer_funds", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_from_bank_id: from.kind === "bank" ? from.id : null,
    p_from_cash_id: from.kind === "cash" ? from.id : null,
    p_to_bank_id: to.kind === "bank" ? to.id : null,
    p_to_cash_id: to.kind === "cash" ? to.id : null,
    p_amount: amount,
    p_date: date,
    p_note: note,
    p_exchange_rate: exchangeRate
  });
  if (error) return { error: rpcErrorMessage(error.message) };
  await logAudit({ action: "create", entity: "fund_transfer", entityId: undefined, meta: { from: `${from.kind}:${from.id}`, to: `${to.kind}:${to.id}`, amount, date }, dealerId });
  revalidatePath("/finance");
  if (from.kind === "cash") revalidatePath(`/finance/cash-boxes/${from.id}`);
  if (to.kind === "cash") revalidatePath(`/finance/cash-boxes/${to.id}`);
  return { success: "Transferencia registrada" };
});

export const postTransactionAction = withPermission("finance.transactions", async (formData: FormData, dealerId: string) => {
  const transactionId = String(formData.get("transaction_id") ?? "").trim();
  const counterpartyAccountId = optionalAccountId(formData, "counterparty_account_id");
  if (!transactionId) return { error: "Movimiento requerido" };

  const adminSupabase = createSupabaseAdminClient();
  const { data: transaction, error: transactionError } = await adminSupabase
    .from("transactions")
    .select("id, record_status, origin_type, currency, exchange_rate")
    .eq("id", transactionId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (transactionError || !transaction) return { error: "El movimiento no existe para este concesionario" };
  if (transaction.record_status !== "active") return { error: "No se puede contabilizar un movimiento anulado" };
  if (!counterpartyAccountId) return { error: "Selecciona una cuenta de contrapartida" };
  const rateValue = String(formData.get("exchange_rate") ?? "").trim();
  const providedRate = rateValue ? Number(rateValue) : null;
  if (providedRate !== null && (!Number.isFinite(providedRate) || providedRate <= 0)) {
    return { error: "La tasa de cambio debe ser mayor que cero" };
  }
  const usdRate = transaction.currency === "USD" ? (providedRate ?? (transaction.exchange_rate ? Number(transaction.exchange_rate) : null)) : null;
  if (transaction.currency === "USD" && usdRate === null) {
    return { error: "Indica la tasa DOP por USD para contabilizar este movimiento en dólares." };
  }
  const { data: existingEntry, error: entryError } = await adminSupabase
    .from("journal_entries")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("source_type", "manual_transaction")
    .eq("source_id", transactionId)
    .is("reversal_of", null)
    .eq("status", "posted")
    .maybeSingle();
  if (entryError) return { error: entryError.message };
  if (existingEntry) return { error: "El movimiento ya está contabilizado" };

  const { error } = await adminSupabase.rpc("post_manual_transaction", {
    p_transaction_id: transactionId,
    p_counterparty_account_id: counterpartyAccountId,
    p_exchange_rate: usdRate
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "transaction", entityId: transactionId, meta: { to: "posted", counterpartyAccountId, ...(usdRate !== null ? { exchangeRate: usdRate } : {}) }, dealerId });
  revalidatePath("/finance");
  return { success: "Movimiento contabilizado" };
});

export const voidTransferAction = withPermission("finance.cash_boxes", async (formData: FormData, dealerId: string, userId: string) => {
  const groupId = String(formData.get("transfer_group_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!groupId) return { error: "Transferencia requerida" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("void_transfer", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_group_id: groupId,
    p_reason: reason
  });
  if (error) return { error: rpcErrorMessage(error.message) };
  await logAudit({ action: "update", entity: "fund_transfer", meta: { to: "voided", reason }, dealerId });
  revalidatePath("/finance");
  return { success: "Transferencia anulada" };
});

export const createPayableAction = withPermission("finance.payables", async (formData: FormData, dealerId: string) => {
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("amount") ?? 0);
  const supplierId = String(formData.get("supplier_id") ?? "").trim() || null;
  const is609Reportable = formData.get("is_609_reportable") === "on";
  if (!description || amount <= 0) return { error: "Datos incompletos" };

  const supabase = await createSupabaseServerClient();
  if (is609Reportable) {
    if (!supplierId) return { error: "Vincula un proveedor no residente para clasificar el servicio en el 609" };
    const { data: supplier, error: supplierError } = await supabase.from("suppliers")
      .select("id, is_foreign")
      .eq("id", supplierId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (supplierError) return { error: "No se pudo verificar la residencia fiscal del proveedor" };
    if (!supplier?.is_foreign) return { error: "El proveedor debe estar marcado como no residente para usar el 609" };
  }

  const { data, error } = await supabase
    .from("payables")
    .insert({
      dealer_id: dealerId,
      description,
      amount,
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      due_date: String(formData.get("due_date") ?? "") || null,
      supplier_id: supplierId,
      is_609_reportable: is609Reportable,
      status: "open"
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "payable", entityId: data.id, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta por pagar registrada" };
});

const payableEditSchema = z.object({
  payable_id: z.string().uuid(),
  description: z.string().trim().min(1, "La descripción es obligatoria").max(300),
  amount: z.coerce.number().positive("El monto debe ser mayor que cero").max(999_999_999_999.99),
  currency: z.enum(["DOP", "USD"]),
  due_date: z.string().refine((value) => value === "" || isValidDate(value), "La fecha de vencimiento no es válida"),
  supplier_id: z.string().uuid().nullable()
});

export const updatePayableAction = withPermission("finance.payables", async (formData: FormData, dealerId: string, userId: string) => {
  const rawSupplier = String(formData.get("supplier_id") ?? "").trim();
  const parsed = payableEditSchema.safeParse({
    payable_id: String(formData.get("payable_id") ?? ""),
    description: String(formData.get("description") ?? ""),
    amount: String(formData.get("amount") ?? ""),
    currency: String(formData.get("currency") ?? "DOP"),
    due_date: String(formData.get("due_date") ?? "").trim(),
    supplier_id: rawSupplier && rawSupplier !== "__none" ? rawSupplier : null
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos incompletos" };
  const edit = parsed.data;

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("update_payable", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payable_id: edit.payable_id,
    p_description: edit.description,
    p_amount: edit.amount,
    p_currency: edit.currency,
    p_due_date: edit.due_date || null,
    p_supplier_id: edit.supplier_id
  });
  if (error) return { error: payableErrorMessage(error) };
  await logAudit({ action: "update", entity: "payable", entityId: edit.payable_id, meta: { event: "edit", amount: edit.amount, currency: edit.currency }, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta por pagar actualizada" };
});

export const cancelPayableAction = withPermission("finance.payables", async (formData: FormData, dealerId: string, userId: string) => {
  const payableId = String(formData.get("payable_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(payableId).success) return { error: "Cuenta por pagar requerida" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("cancel_payable", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payable_id: payableId,
    p_reason: reason
  });
  if (error) return { error: payableErrorMessage(error) };
  await logAudit({ action: "update", entity: "payable", entityId: payableId, meta: { event: "cancel", reason }, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta por pagar cancelada" };
});


export const registerSupplierPayablePaymentAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;

  const supabase = await createSupabaseServerClient();
  const { data: payable, error: payableError } = await supabase.from("payables")
    .select("id, status, currency")
    .eq("id", String(raw.payable_id ?? ""))
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (payableError || !payable || payable.status !== "open") return { error: "La cuenta por pagar no está disponible" };

  const parsed = parseSupplierPayment(raw, payable.currency);
  if (!parsed.ok) return { error: parsed.error };
  const payment = parsed.data;

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: payment.paymentId,
    p_payable_id: payment.payableId,
    p_amount: payment.amount,
    p_payment_date: payment.paidAt,
    p_method: payment.method,
    p_note: payment.note,
    p_document_id: payment.documentId,
    p_payment_form: payment.documentId ? payment.paymentForm : null,
    // Con factura 606 la tasa es la del documento; sin ella, solo un pago en dólares la lleva.
    p_exchange_rate: payment.documentId || payable.currency === "USD" ? payment.exchangeRate : null,
    p_itbis_retained: payment.itbisRetained,
    p_isr_retention_type: payment.documentId ? payment.isrRetentionType : null,
    p_isr_retained: payment.isrRetained,
    p_cash_box_id: payment.cashBoxId,
    p_bank_account_id: payment.bankAccountId,
    p_reference: payment.reference
  });
  if (error) return { error: supplierPaymentErrorMessage(error, { checkNumber: payment.method === "check" ? payment.reference : null }) };

  await logAudit({
    action: "create",
    entity: "supplier_payable_payment",
    entityId: payment.paymentId,
    meta: {
      payable_id: payment.payableId,
      document_id: payment.documentId,
      amount: payment.amount,
      method: payment.method,
      bank_account_id: payment.bankAccountId,
      cash_box_id: payment.cashBoxId
    },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/impuestos/606");
  return { success: "Pago registrado y conciliado con la cuenta por pagar" };
});

// Anula un pago a proveedor, con o sin factura 606: devuelve el saldo a la cuenta por pagar, anula el movimiento del banco o
// de la caja (el dinero vuelve) y reversa el asiento.
export const voidSupplierPaymentAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const paymentId = String(formData.get("payment_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(paymentId).success) return { error: "Pago no encontrado" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("void_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: paymentId,
    p_reason: reason
  });
  if (error) return { error: supplierPaymentErrorMessage(error) };

  await logAudit({ action: "status_change", entity: "supplier_payable_payment", entityId: paymentId, meta: { record_status: "voided", reason }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/impuestos/606");
  return { success: "Pago anulado: el saldo vuelve a la cuenta por pagar" };
});

// Paga varias facturas de un proveedor con un solo pago: un pago por factura (con sus retenciones y 606) y un solo
// movimiento del banco o la caja por el total. Todo o nada; reintentar el mismo envío no duplica nada.
export const registerSupplierBatchPaymentAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;

  const parsed = parseSupplierPaymentBatch(raw);
  if (!parsed.ok) return { error: parsed.error, notWritten: true };
  const batch = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: existingBatch, error: batchReadError } = await supabase.from("supplier_payment_batches")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("id", batch.batchId)
    .maybeSingle();
  if (batchReadError) return { error: "No se pudo verificar el intento previo. Intenta de nuevo", notWritten: true };
  const { data: payables, error: payablesError } = await supabase.from("payables")
    .select("id, currency, supplier_id")
    .in("id", batch.lines.map((line) => line.payableId))
    .eq("dealer_id", dealerId);
  if (payablesError || !payables || payables.length !== batch.lines.length) {
    return { error: "Alguna cuenta por pagar ya no está disponible. Actualiza la pantalla e intenta de nuevo", notWritten: true };
  }
  if (new Set(payables.map((payable) => payable.supplier_id)).size !== 1 || !payables[0]?.supplier_id) {
    return { error: "Todas las facturas de un pago deben ser del mismo proveedor", notWritten: true };
  }
  if (new Set(payables.map((payable) => payable.currency)).size !== 1) {
    return { error: "Todas las facturas de un pago deben estar en la misma moneda", notWritten: true };
  }
  const currency = payables[0].currency;

  const built = buildBatchRpcLines(batch, currency, (payableId) => batchPaymentId(batch.batchId, payableId));
  if (!built.ok) return { error: built.error, notWritten: true };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("record_supplier_batch_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_batch_id: batch.batchId,
    p_payment_date: batch.paidAt,
    p_method: batch.method,
    p_note: batch.note,
    p_lines: built.lines,
    p_cash_box_id: batch.cashBoxId,
    p_bank_account_id: batch.bankAccountId,
    p_reference: batch.reference
  });
  if (error) return { error: supplierPaymentErrorMessage(error) };

  const total = batchTotals(batch.lines).paid;
  if (!existingBatch) {
    await logAudit({
      action: "create",
      entity: "supplier_payment_batch",
      entityId: batch.batchId,
      meta: {
        supplier_id: payables[0].supplier_id,
        payable_ids: batch.lines.map((line) => line.payableId),
        total,
        method: batch.method,
        bank_account_id: batch.bankAccountId,
        cash_box_id: batch.cashBoxId
      },
      dealerId
    });
  }
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/suppliers/[id]", "page");
  revalidatePath("/impuestos/606");
  return { success: `Pago registrado: ${batch.lines.length} facturas por ${total.toFixed(2)} ${currency}` };
});

// La fila se consulta con RLS y también se restringe al actor que la creó; ausencia no confirma que el intento falló.
export const getSupplierBatchAttemptStatusAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const batchId = String(formData.get("batch_id") ?? "").trim();
  if (!z.string().uuid().safeParse(batchId).success) return { error: "No se pudo comprobar el intento pendiente" };

  const supabase = await createSupabaseServerClient();
  const { data: batch, error } = await supabase.from("supplier_payment_batches")
    .select("id, record_status")
    .eq("dealer_id", dealerId)
    .eq("created_by", userId)
    .eq("id", batchId)
    .maybeSingle();
  if (error) return { error: "No se pudo comprobar el intento pendiente" };
  if (!batch) return { success: "pending" };
  return { success: batch.record_status === "voided" ? "registered:voided" : "registered:active" };
});

// Anula el pago completo de varias facturas: devuelve el saldo a cada cuenta por pagar, el dinero al banco o a la caja
// (una sola vez) y reversa los asientos.
export const voidSupplierBatchAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const batchId = String(formData.get("batch_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(batchId).success) return { error: "Pago no encontrado" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("void_supplier_payment_batch", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_batch_id: batchId,
    p_reason: reason
  });
  if (error) return { error: supplierPaymentErrorMessage(error) };

  await logAudit({ action: "status_change", entity: "supplier_payment_batch", entityId: batchId, meta: { record_status: "voided", reason }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/suppliers/[id]", "page");
  revalidatePath("/impuestos/606");
  return { success: "Pago anulado: cada factura recupera su saldo y el dinero vuelve al banco o a la caja" };
});

const receiptLineSchema = z.object({
  method: z.enum(["cash", "transfer", "card", "check", "other"]),
  amount: z.number().finite().positive(),
  cash_box_id: z.string().uuid().nullable(),
  bank_account_id: z.string().uuid().nullable(),
  reference: z.string().trim().max(80).nullable()
});

const receiptSchema = z.object({
  receipt_id: z.string().uuid(),
  receivable_id: z.string().uuid(),
  amortization_id: z.string().uuid().nullable(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  itbis_retained: z.number().finite().nonnegative(),
  note: z.string().trim().max(500).nullable(),
  lines: z.array(receiptLineSchema).min(1, "Agrega al menos una forma de pago").max(MAX_RECEIPT_LINES, "Un recibo admite hasta diez formas de pago")
});

// Registra un recibo: una o varias formas de pago (efectivo, transferencia, cheque…) aplicadas a una misma cuota en
// una sola operación. Si una línea falla no se guarda ninguna.
export const registerReceiptAction = withPermission("finance.receipts", async (formData: FormData, dealerId: string, userId: string) => {
  const readText = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const readAmount = (name: string) => {
    const value = readText(name);
    return value === "" ? 0 : Number(value);
  };
  let rawLines: unknown = [];
  try {
    rawLines = JSON.parse(readText("lines") || "[]");
  } catch {
    return { error: "Las formas de pago del cobro no son válidas" };
  }
  if (!Array.isArray(rawLines)) return { error: "Las formas de pago del cobro no son válidas" };
  const rawAmortizationId = readText("amortization_id");
  const parsed = receiptSchema.safeParse({
    receipt_id: readText("receipt_id"),
    receivable_id: readText("receivable_id"),
    amortization_id: !rawAmortizationId || rawAmortizationId === "__oldest" ? null : rawAmortizationId,
    paid_at: readText("paid_at") || new Date().toISOString().slice(0, 10),
    itbis_retained: readAmount("itbis_retained"),
    note: readText("note") || null,
    lines: rawLines.map((raw) => {
      const line = (raw ?? {}) as Record<string, unknown>;
      return {
        method: line.method ?? "cash",
        amount: Number(line.amount),
        cash_box_id: typeof line.cash_box_id === "string" && line.cash_box_id ? line.cash_box_id : null,
        bank_account_id: typeof line.bank_account_id === "string" && line.bank_account_id ? line.bank_account_id : null,
        reference: typeof line.reference === "string" && line.reference.trim() ? line.reference : null
      };
    })
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos del cobro inválidos" };
  const receipt = parsed.data;
  const paidDate = new Date(`${receipt.paid_at}T00:00:00.000Z`);
  if (Number.isNaN(paidDate.getTime()) || paidDate.toISOString().slice(0, 10) !== receipt.paid_at) return { error: "La fecha del cobro no es válida" };
  const rawItbis = readText("itbis_retained");
  if ((rawItbis !== "" && parseMonetaryInput(rawItbis) === null) || !isValidMonetaryAmount(receipt.itbis_retained, { allowZero: true })) {
    return { error: "El ITBIS retenido debe ser un monto válido con hasta dos decimales" };
  }

  const lines = [];
  for (const [index, line] of receipt.lines.entries()) {
    const label = receipt.lines.length > 1 ? `Forma de pago ${index + 1}: ` : "";
    const rawLineAmount = (rawLines[index] as Record<string, unknown> | undefined)?.amount;
    if (parseMonetaryInput(rawLineAmount) === null || !isValidMonetaryAmount(line.amount)) {
      return { error: `${label}el monto admite hasta dos decimales` };
    }
    const destination = receiptDestination(line.method);
    if (destination === "cash_box" && !line.cash_box_id) return { error: `${label}selecciona la caja donde entra el efectivo` };
    if (destination === "bank_account" && !line.bank_account_id) return { error: `${label}selecciona la cuenta bancaria donde entra el cobro` };
    lines.push({
      payment_id: receiptLineId(receipt.receipt_id, index),
      method: line.method,
      amount: line.amount,
      cash_box_id: destination === "cash_box" ? line.cash_box_id : null,
      bank_account_id: destination === "bank_account" ? line.bank_account_id : null,
      reference: destination === "bank_account" ? line.reference : null
    });
  }
  const received = lines.reduce((sum, line) => sum + Math.round(line.amount * 100), 0) / 100;

  const supabase = await createSupabaseServerClient();
  const hasExistingReceipt = async () => {
    const { data: existingLine, error: existingError } = await supabase
      .from("payments")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("receipt_id", receipt.receipt_id)
      .limit(1)
      .maybeSingle();
    return Boolean(existingError || existingLine);
  };

  const { data: receivable, error: receivableError } = await supabase
    .from("receivables")
    .select("id, status")
    .eq("id", receipt.receivable_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (receivableError || !receivable) return { error: "La cuenta por cobrar no existe o no está disponible" };
  if ((receivable.status === "paid" || receivable.status === "cancelled") && !(await hasExistingReceipt())) {
    return { error: "La cuenta por cobrar está cerrada y no admite cobros" };
  }

  if (receipt.amortization_id) {
    const { data: amortization, error: amortizationError } = await supabase
      .from("amortizations")
      .select("id, status, amount, paid_amount")
      .eq("id", receipt.amortization_id)
      .eq("receivable_id", receipt.receivable_id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (amortizationError || !amortization) return { error: "La cuota no existe o no pertenece a esta cuenta" };

    const remaining = Number(amortization.amount) - Number(amortization.paid_amount ?? 0);
    const settlement = installmentSettlement(amortization.status, remaining);
    if (settlement === "adjusted") return { error: "La cuota fue ajustada y ya no admite cobros" };
    if (settlement !== "collectible" && !(await hasExistingReceipt())) {
      return { error: "La cuota está saldada o no admite cobros" };
    }
  }

  const adminSupabase = createSupabaseAdminClient();
  const { data, error } = await adminSupabase.rpc("record_receivable_receipt", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_receipt_id: receipt.receipt_id,
    p_receivable_id: receipt.receivable_id,
    p_amortization_id: receipt.amortization_id,
    p_payment_date: receipt.paid_at,
    p_note: receipt.note,
    p_itbis_retained: receipt.itbis_retained,
    p_lines: lines
  });
  if (error) return { error: receiptErrorMessage(error) };

  const created = typeof data === "object" && data !== null && "created" in data && (data as { created?: unknown }).created === true;
  if (created) {
    await logAudit({
      action: "create",
      entity: "receivable_receipt",
      entityId: receipt.receipt_id,
      meta: {
        receivable_id: receipt.receivable_id,
        amortization_id: receipt.amortization_id,
        amount: received,
        itbis_retained: receipt.itbis_retained,
        lines: lines.map((line) => ({ payment_id: line.payment_id, method: line.method, amount: line.amount, cash_box_id: line.cash_box_id, bank_account_id: line.bank_account_id }))
      },
      dealerId
    });
  }
  revalidatePath("/finance");
  revalidatePath(`/finance/receivables/${receipt.receivable_id}`);
  revalidatePath("/impuestos/declaraciones");
  return { success: lines.length > 1 ? "Cobro registrado con varias formas de pago" : "Cobro registrado" };
});

// Anula un cobro de una cuenta por cobrar: devuelve el saldo a la cuota, anula el movimiento del banco o de la caja
// (el dinero sale) y reversa el asiento. Solo los cobros que registran su cuota se pueden anular.
export const voidReceiptAction = withPermission("finance.void_receipts", async (formData: FormData, dealerId: string, userId: string) => {
  const receiptId = String(formData.get("receipt_id") ?? "").trim();
  const paymentId = String(formData.get("payment_id") ?? "").trim();
  const receivableId = String(formData.get("receivable_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const isReceipt = receiptId !== "";
  if (!z.string().uuid().safeParse(isReceipt ? receiptId : paymentId).success) return { error: isReceipt ? "Recibo no encontrado" : "Cobro no encontrado" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  // Un recibo se anula completo (todas sus formas de pago a la vez); un cobro anterior, suelto.
  const adminSupabase = createSupabaseAdminClient();
  const { error } = isReceipt
    ? await adminSupabase.rpc("void_receivable_receipt", { p_dealer_id: dealerId, p_actor_id: userId, p_receipt_id: receiptId, p_reason: reason })
    : await adminSupabase.rpc("void_receivable_payment", { p_dealer_id: dealerId, p_actor_id: userId, p_payment_id: paymentId, p_reason: reason });
  if (error) return { error: receiptErrorMessage(error, isReceipt ? "No se pudo anular el recibo" : "No se pudo anular el cobro") };

  await logAudit({
    action: "status_change",
    entity: isReceipt ? "receivable_receipt" : "receivable_payment",
    entityId: isReceipt ? receiptId : paymentId,
    meta: { record_status: "voided", reason },
    dealerId
  });
  revalidatePath("/finance");
  if (z.string().uuid().safeParse(receivableId).success) revalidatePath(`/finance/receivables/${receivableId}`);
  revalidatePath("/impuestos/declaraciones");
  return {
    success: isReceipt
      ? "Recibo anulado: el saldo vuelve a la cuota y el dinero sale del banco o de la caja de cada forma de pago"
      : "Cobro anulado: el saldo vuelve a la cuota y el dinero sale del banco o de la caja"
  };
});

export const payCommissionAction = withPermission("finance.commissions", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseCommissionPayment(formData, todayInDealerZone());
  if (!parsed.ok) return { error: parsed.error };
  const p = parsed.payment;

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("pay_commission", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_commission_id: p.commission_id,
    p_payment_date: p.payment_date,
    p_method: p.method,
    p_cash_box_id: p.cash_box_id,
    p_bank_account_id: p.bank_account_id,
    p_exchange_rate: p.exchange_rate,
    p_reference: p.reference,
    p_note: p.note
  });
  if (error) return { error: commissionErrorMessage(error, "No se pudo registrar el pago de la comisión.") };

  await logAudit({
    action: "update",
    entity: "commission",
    entityId: p.commission_id,
    meta: { to: "paid", method: p.method, payment_date: p.payment_date },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/sales");
  revalidatePath("/accounting");
  return { success: "Comisión pagada y contabilizada" };
});

export const voidCommissionPaymentAction = withPermission("finance.commissions", async (formData: FormData, dealerId: string, userId: string) => {
  const commissionId = String(formData.get("commission_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const reversalCashBoxId = String(formData.get("reversal_cash_box_id") ?? "").trim() || null;
  if (!commissionId) return { error: "Comisión requerida" };
  if (reason.length < 5) return { error: "Indica un motivo de anulación de al menos cinco caracteres" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("void_commission_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_commission_id: commissionId,
    p_reason: reason,
    p_reversal_cash_box_id: reversalCashBoxId
  });
  if (error) return { error: commissionErrorMessage(error, "No se pudo anular el pago de la comisión.") };

  await logAudit({
    action: "status_change",
    entity: "commission",
    entityId: commissionId,
    meta: { to: "pending", void_reason: reason },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/sales");
  revalidatePath("/accounting");
  return { success: "Pago de comisión anulado y reversado" };
});

// Entrega un anticipo a un proveedor: sale de un banco o de una caja y queda como saldo a su favor.
export const registerSupplierAdvanceAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;
  const parsed = parseSupplierAdvance(raw);
  if (!parsed.ok) return { error: parsed.error };
  const advance = parsed.data;

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("record_supplier_advance", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_advance_id: advance.advanceId,
    p_supplier_id: advance.supplierId,
    p_amount: advance.amount,
    p_advance_date: advance.advanceDate,
    p_method: advance.method,
    p_note: advance.note,
    p_exchange_rate: advance.exchangeRate,
    p_cash_box_id: advance.cashBoxId,
    p_bank_account_id: advance.bankAccountId,
    p_reference: advance.reference
  });
  if (error) return { error: advanceErrorMessage(error, "No se pudo registrar el anticipo") };

  await logAudit({
    action: "create",
    entity: "supplier_advance",
    entityId: advance.advanceId,
    meta: { supplier_id: advance.supplierId, amount: advance.amount, method: advance.method, bank_account_id: advance.bankAccountId, cash_box_id: advance.cashBoxId },
    dealerId
  });
  revalidatePath("/finance");
  return { success: "Anticipo registrado: el dinero salió del banco o de la caja y queda a favor del proveedor" };
});

// Aplica un anticipo a una cuenta por pagar del mismo proveedor y moneda. No mueve dinero: baja el saldo de la cuenta.
export const applySupplierAdvanceAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;
  const parsed = parseAdvanceApplication(raw);
  if (!parsed.ok) return { error: parsed.error };
  const application = parsed.data;

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("apply_supplier_advance", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: application.paymentId,
    p_advance_id: application.advanceId,
    p_payable_id: application.payableId,
    p_amount: application.amount,
    p_applied_on: application.appliedOn,
    p_note: application.note
  });
  if (error) return { error: advanceErrorMessage(error, "No se pudo aplicar el anticipo") };

  await logAudit({
    action: "create",
    entity: "supplier_advance_application",
    entityId: application.paymentId,
    meta: { advance_id: application.advanceId, payable_id: application.payableId, amount: application.amount },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  return { success: "Anticipo aplicado a la cuenta por pagar" };
});

// Anula un anticipo sin aplicaciones activas: el dinero vuelve al banco o a la caja y se reversa el asiento.
export const voidSupplierAdvanceAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const advanceId = String(formData.get("advance_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(advanceId).success) return { error: "Anticipo no encontrado" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("void_supplier_advance", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_advance_id: advanceId,
    p_reason: reason
  });
  if (error) return { error: advanceErrorMessage(error, "No se pudo anular el anticipo") };

  await logAudit({ action: "status_change", entity: "supplier_advance", entityId: advanceId, meta: { record_status: "voided", reason }, dealerId });
  revalidatePath("/finance");
  return { success: "Anticipo anulado: el dinero vuelve al banco o a la caja" };
});

// Aplica una nota de crédito de proveedor a una cuenta por pagar del mismo proveedor y moneda. No mueve dinero ni genera
// asiento propio: el asiento ya se hizo al registrar la nota; aquí solo baja el saldo de la cuenta por pagar.
export const applySupplierCreditNoteAction = withPermission("finance.supplier_payments", async (formData: FormData, dealerId: string, userId: string) => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;
  const parsed = parseCreditNoteApplication(raw);
  if (!parsed.ok) return { error: parsed.error };
  const application = parsed.data;

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("apply_supplier_credit_note", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: application.paymentId,
    p_note_id: application.creditNoteId,
    p_payable_id: application.payableId,
    p_amount: application.amount,
    p_applied_on: application.appliedOn,
    p_note: application.note
  });
  if (error) return { error: creditNoteErrorMessage(error, "No se pudo aplicar la nota de crédito") };

  await logAudit({
    action: "create",
    entity: "supplier_credit_note_application",
    entityId: application.paymentId,
    meta: { credit_note_id: application.creditNoteId, payable_id: application.payableId, amount: application.amount },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/finance/expenses");
  revalidatePath("/finance/suppliers");
  return { success: "Nota de crédito aplicada a la cuenta por pagar" };
});

export const saveBankChargeTypeAccountsAction = withPermission(
  "finance",
  async (formData: FormData, dealerId: string, userId: string) => {
    const supabase = await createSupabaseServerClient();

    for (const chargeType of BANK_CHARGE_TYPES) {
      const accountId = String(formData.get(`account_${chargeType}`) ?? "").trim();
      if (!accountId) {
        await supabase
          .from("bank_charge_type_accounts")
          .delete()
          .eq("dealer_id", dealerId)
          .eq("charge_type", chargeType);
        continue;
      }

      const { error } = await supabase.from("bank_charge_type_accounts").upsert(
        {
          dealer_id: dealerId,
          charge_type: chargeType,
          accounting_account_id: accountId,
          updated_by: userId,
        },
        { onConflict: "dealer_id,charge_type" }
      );
      if (error) return { error: error.message };
    }

    await logAudit({
      action: "update",
      entity: "bank_charge_type_accounts",
      entityId: dealerId,
      dealerId,
    });

    revalidatePath("/finance/charges");
    return { success: "Cuentas contables de cargos bancarios actualizadas." };
  }
);
