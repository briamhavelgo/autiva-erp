"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { payableErrorMessage } from "@/lib/payable-edit";
import { installmentSettlement } from "@/lib/receivable-installments";
import { parseTransactionSource } from "@/lib/transaction-source";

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

export const createBankAccountAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const updateBankAccountAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const createTransactionAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const source = parseTransactionSource(String(formData.get("source") ?? ""));
  if (!source) return { error: "Selecciona la cuenta o caja del movimiento" };
  const type = String(formData.get("type") ?? "");
  if (type !== "income" && type !== "expense") return { error: "Tipo de movimiento inválido" };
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

  const conceptId = String(formData.get("conceptId") ?? "").trim();
  let conceptAccountId: string | null = null;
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
  }

  const counterpartyAccountId = conceptId ? null : optionalAccountId(formData, "counterparty_account_id");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0) || null;
  const { data, error } = await supabase
    .from("transactions")
    .insert({
      dealer_id: dealerId,
      bank_account_id: source.kind === "bank" ? source.id : null,
      cash_box_id: source.kind === "cash" ? source.id : null,
      type,
      amount,
      currency: currency as "DOP" | "USD",
      counterparty: String(formData.get("counterparty") ?? "").trim().slice(0, 120) || null,
      cost_center_id: String(formData.get("cost_center_id") ?? "") || null,
      counterparty_account_id: counterpartyAccountId,
      ...(conceptId ? { concept_id: conceptId } : {}),
      document_number: String(formData.get("document_number") ?? "").trim().slice(0, 100) || null,
      reference: String(formData.get("reference") ?? "").trim().slice(0, 200) || null,
      exchange_rate: exchangeRate,
      origin_type: "manual",
      note: String(formData.get("note") ?? "").trim().slice(0, 500) || null,
      date,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "transaction", entityId: data.id, dealerId });
  revalidatePath("/finance");
  if (source.kind === "cash") revalidatePath(`/finance/cash-boxes/${source.id}`);
  if (conceptId ? conceptAccountId : counterpartyAccountId) {
    const adminSupabase = createSupabaseAdminClient();
    const { error: postingError } = await adminSupabase.rpc("post_manual_transaction", {
      p_transaction_id: data.id,
      p_counterparty_account_id: conceptId ? conceptAccountId : null
    });
    if (postingError) return {
      success: `Movimiento guardado, pero no se pudo contabilizar: ${postingError.message}`,
      transactionId: data.id,
      posted: false
    };
  }
  return conceptId
    ? { success: "Movimiento registrado", transactionId: data.id, posted: Boolean(conceptAccountId) }
    : { success: "Movimiento registrado" };
});

export const createCashBoxAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

export const openCashBoxAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

export const closeCashBoxAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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
  const difference = Number(data ?? 0);
  return { success: difference === 0 ? "Caja cerrada sin diferencia" : `Caja cerrada con ${difference > 0 ? "sobrante" : "faltante"} de ${Math.abs(difference).toFixed(2)}` };
});

export const updateCashBoxAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const toggleCashBoxActiveAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const voidTransactionAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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
  return { success: "Movimiento anulado" };
});

export const transferFundsAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

export const postTransactionAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const transactionId = String(formData.get("transaction_id") ?? "").trim();
  const counterpartyAccountId = optionalAccountId(formData, "counterparty_account_id");
  if (!transactionId) return { error: "Movimiento requerido" };

  const adminSupabase = createSupabaseAdminClient();
  const { data: transaction, error: transactionError } = await adminSupabase
    .from("transactions")
    .select("id, record_status, origin_type")
    .eq("id", transactionId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (transactionError || !transaction) return { error: "El movimiento no existe para este concesionario" };
  if (transaction.record_status !== "active") return { error: "No se puede contabilizar un movimiento anulado" };
  if (!counterpartyAccountId) return { error: "Selecciona una cuenta de contrapartida" };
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
    p_counterparty_account_id: counterpartyAccountId
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "transaction", entityId: transactionId, meta: { to: "posted", counterpartyAccountId }, dealerId });
  revalidatePath("/finance");
  return { success: "Movimiento contabilizado" };
});

export const voidTransferAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

export const createPayableAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const updatePayableAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

export const cancelPayableAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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

const supplierPaymentSchema = z.object({
  payment_id: z.string().uuid(),
  payable_id: z.string().uuid(),
  document_id: z.string().uuid().nullable(),
  cash_box_id: z.string().uuid().nullable(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().finite().positive(),
  payment_form: z.number().int().min(1).max(7),
  exchange_rate: z.number().finite().nonnegative(),
  itbis_retained: z.number().finite().nonnegative(),
  isr_retention_type: z.number().int().min(1).max(9).nullable(),
  isr_retained: z.number().finite().nonnegative(),
  note: z.string().trim().max(500).nullable()
});

const paymentMethodByForm: Record<number, string> = {
  1: "cash",
  2: "transfer",
  3: "card",
  4: "credit",
  5: "barter",
  6: "credit_note",
  7: "mixed"
};

export const registerSupplierPayablePaymentAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const readText = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const readAmount = (name: string) => {
    const value = readText(name);
    return value === "" ? 0 : Number(value);
  };
  const rawDocumentId = readText("document_id");
  const parsed = supplierPaymentSchema.safeParse({
    payment_id: readText("payment_id"),
    payable_id: readText("payable_id"),
    document_id: !rawDocumentId || rawDocumentId === "__none" ? null : rawDocumentId,
    cash_box_id: readText("cash_box_id") || null,
    paid_at: readText("paid_at"),
    amount: readAmount("amount"),
    payment_form: Number(readText("payment_form")),
    exchange_rate: readAmount("exchange_rate"),
    itbis_retained: readAmount("itbis_retained"),
    isr_retention_type: readText("isr_retention_type") ? Number(readText("isr_retention_type")) : null,
    isr_retained: readAmount("isr_retained"),
    note: readText("note") || null
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de pago inválidos" };
  const payment = parsed.data;
  const paidDate = new Date(`${payment.paid_at}T00:00:00.000Z`);
  if (Number.isNaN(paidDate.getTime()) || paidDate.toISOString().slice(0, 10) !== payment.paid_at) return { error: "La fecha de pago no es válida" };
  if (payment.isr_retained > 0 && payment.isr_retention_type === null) return { error: "Selecciona el tipo de retención ISR" };
  if (payment.document_id && payment.exchange_rate <= 0) return { error: "Indica una tasa de cambio válida para el documento 606" };
  if (!payment.document_id && (payment.itbis_retained > 0 || payment.isr_retained > 0)) return { error: "Vincula una factura 606 para registrar retenciones" };
  if (payment.payment_form === 1 && !payment.cash_box_id) return { error: "Selecciona la caja de donde sale el efectivo" };
  const cashBoxId = payment.payment_form === 1 ? payment.cash_box_id : null;

  const supabase = await createSupabaseServerClient();
  const { data: payable, error: payableError } = await supabase.from("payables")
    .select("id, status")
    .eq("id", payment.payable_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (payableError || !payable || payable.status !== "open") return { error: "La cuenta por pagar no está disponible" };

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("record_supplier_payable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: payment.payment_id,
    p_payable_id: payment.payable_id,
    p_amount: payment.amount,
    p_payment_date: payment.paid_at,
    p_method: paymentMethodByForm[payment.payment_form] ?? "cash",
    p_note: payment.note,
    p_document_id: payment.document_id,
    p_payment_form: payment.document_id ? payment.payment_form : null,
    p_exchange_rate: payment.document_id ? payment.exchange_rate : null,
    p_itbis_retained: payment.itbis_retained,
    p_isr_retention_type: payment.document_id ? payment.isr_retention_type : null,
    p_isr_retained: payment.isr_retained,
    p_cash_box_id: cashBoxId
  });
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "supplier_payable_payment", entityId: payment.payment_id, meta: { payable_id: payment.payable_id, document_id: payment.document_id, amount: payment.amount }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/impuestos/606");
  return { success: "Pago registrado y conciliado con la cuenta por pagar" };
});

const receiptSchema = z.object({
  payment_id: z.string().uuid(),
  receivable_id: z.string().uuid(),
  amortization_id: z.string().uuid().nullable(),
  cash_box_id: z.string().uuid().nullable(),
  paid_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount: z.number().finite().positive(),
  itbis_retained: z.number().finite().nonnegative(),
  method: z.enum(["cash", "transfer", "card", "check", "other"]),
  note: z.string().trim().max(500).nullable()
});

export const registerReceiptAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const readText = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const readAmount = (name: string) => {
    const value = readText(name);
    return value === "" ? 0 : Number(value);
  };
  const rawAmortizationId = readText("amortization_id");
  const parsed = receiptSchema.safeParse({
    payment_id: readText("payment_id"),
    receivable_id: readText("receivable_id"),
    amortization_id: !rawAmortizationId || rawAmortizationId === "__oldest" ? null : rawAmortizationId,
    cash_box_id: readText("cash_box_id") || null,
    paid_at: readText("paid_at") || new Date().toISOString().slice(0, 10),
    amount: readAmount("amount"),
    itbis_retained: readAmount("itbis_retained"),
    method: readText("method") || "cash",
    note: readText("note") || null
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos del cobro inválidos" };
  const receipt = parsed.data;
  const paidDate = new Date(`${receipt.paid_at}T00:00:00.000Z`);
  if (Number.isNaN(paidDate.getTime()) || paidDate.toISOString().slice(0, 10) !== receipt.paid_at) return { error: "La fecha del cobro no es válida" };
  if (receipt.method === "cash" && !receipt.cash_box_id) return { error: "Selecciona la caja donde entra el efectivo" };
  const cashBoxId = receipt.method === "cash" ? receipt.cash_box_id : null;

  const supabase = await createSupabaseServerClient();
  const { data: receivable, error: receivableError } = await supabase
    .from("receivables")
    .select("id, status")
    .eq("id", receipt.receivable_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (receivableError || !receivable) return { error: "La cuenta por cobrar no existe o no está disponible" };
  if (receivable.status === "paid" || receivable.status === "cancelled") {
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
    if (settlement !== "collectible") return { error: "La cuota está saldada o no admite cobros" };
  }

  const adminSupabase = createSupabaseAdminClient();
  const { error } = await adminSupabase.rpc("record_receivable_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: receipt.payment_id,
    p_receivable_id: receipt.receivable_id,
    p_amortization_id: receipt.amortization_id,
    p_amount: receipt.amount,
    p_itbis_retained: receipt.itbis_retained,
    p_method: receipt.method,
    p_payment_date: receipt.paid_at,
    p_note: receipt.note,
    p_cash_box_id: cashBoxId
  });
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "receivable_payment", entityId: receipt.payment_id, meta: { receivable_id: receipt.receivable_id, amortization_id: receipt.amortization_id, amount: receipt.amount, itbis_retained: receipt.itbis_retained }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/receivables/${receipt.receivable_id}`);
  revalidatePath("/impuestos/declaraciones");
  return { success: "Cobro registrado" };
});

export const payCommissionAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const commissionId = String(formData.get("commission_id") ?? "");
  if (!commissionId) return { error: "Comisión requerida" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("commissions")
    .update({ status: "paid", paid_at: new Date().toISOString() })
    .eq("id", commissionId)
    .eq("dealer_id", dealerId)
    .eq("status", "pending")
    .select("id");
  if (error) return { error: error.message };
  if (!data || data.length === 0) return { error: "La comisión no existe o ya está pagada" };

  await logAudit({ action: "update", entity: "commission", entityId: commissionId, meta: { to: "paid" }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/sales");
  return { success: "Comisión marcada como pagada" };
});
