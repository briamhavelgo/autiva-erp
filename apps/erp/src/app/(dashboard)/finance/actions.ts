"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { installmentSettlement } from "@/lib/receivable-installments";

export const createBankAccountAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const bankName = String(formData.get("bank_name") ?? "");
  if (bankName.trim().length < 2) return { error: "Banco requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("bank_accounts")
    .insert({
      dealer_id: dealerId,
      name: bankName,
      account_type: String(formData.get("account_name") ?? "").trim() || "checking",
      account_no: String(formData.get("account_number") ?? "").trim() || null,
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      balance: Number(formData.get("balance") ?? 0) || 0
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "bank_account", entityId: data.id, dealerId });
  revalidatePath("/finance");
  return { success: "Cuenta bancaria creada" };
});

export const createTransactionAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const accountId = String(formData.get("account_id") ?? "");
  const kind = String(formData.get("kind") ?? "") as "deposit" | "withdrawal";
  const amount = Number(formData.get("amount") ?? 0);
  if (!accountId) return { error: "Cuenta requerida" };
  if (amount <= 0) return { error: "Monto inválido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transactions")
    .insert({
      dealer_id: dealerId,
      bank_account_id: accountId,
      type: kind,
      amount,
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      note: String(formData.get("concept") ?? "").trim() || null,
      cost_center_id: String(formData.get("cost_center_id") ?? "") || null,
      date: new Date().toISOString().slice(0, 10),
      created_by: (await getSession())?.profile?.id ?? null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "transaction", entityId: data.id, dealerId });
  revalidatePath("/finance");
  return { success: "Movimiento registrado" };
});

export const createCashBoxAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("cash_boxes")
    .insert({
      dealer_id: dealerId,
      name: String(formData.get("name") ?? "").trim() || "Caja principal",
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      balance: Number(formData.get("balance") ?? 0) || 0
    });
  if (error) return { error: error.message };
  revalidatePath("/finance");
  return { success: "Caja creada" };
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

const supplierPaymentSchema = z.object({
  payment_id: z.string().uuid(),
  payable_id: z.string().uuid(),
  document_id: z.string().uuid().nullable(),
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
    p_isr_retained: payment.isr_retained
  });
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "supplier_payable_payment", entityId: payment.payment_id, meta: { payable_id: payment.payable_id, document_id: payment.document_id, amount: payment.amount }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/ncf/606");
  return { success: "Pago registrado y conciliado con la cuenta por pagar" };
});

const receiptSchema = z.object({
  payment_id: z.string().uuid(),
  receivable_id: z.string().uuid(),
  amortization_id: z.string().uuid().nullable(),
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
    p_note: receipt.note
  });
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "receivable_payment", entityId: receipt.payment_id, meta: { receivable_id: receipt.receivable_id, amortization_id: receipt.amortization_id, amount: receipt.amount, itbis_retained: receipt.itbis_retained }, dealerId });
  revalidatePath("/finance");
  revalidatePath(`/finance/receivables/${receipt.receivable_id}`);
  revalidatePath("/ncf/declaraciones");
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
