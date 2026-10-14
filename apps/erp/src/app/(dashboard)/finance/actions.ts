"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { createSupabaseServerClient } from "@autiva/database";
import { getSession, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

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
  if (!description || amount <= 0) return { error: "Datos incompletos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("payables")
    .insert({
      dealer_id: dealerId,
      description,
      amount,
      currency: String(formData.get("currency") ?? "DOP") as "DOP" | "USD",
      due_date: String(formData.get("due_date") ?? "") || null,
      supplier_id: String(formData.get("supplier_id") ?? "") || null,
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

export const registerReceiptAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const id = String(formData.get("receivable_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const itbisRetained = Number(formData.get("itbis_retained") ?? 0);
  if (!id || amount <= 0 || !(itbisRetained >= 0)) return { error: "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: amortizations } = await supabase
    .from("amortizations")
    .select("id, amount, paid_amount, itbis_retained, status")
    .eq("receivable_id", id)
    .order("due_date");
  if (!amortizations?.length) return { error: "No hay amortizaciones" };

  const target = amortizations.find((a) => a.status !== "paid");
  if (!target) return { error: "Amortizaciones completadas" };

  const newPaid = (target.paid_amount ?? 0) + amount + itbisRetained;
  if (newPaid > target.amount + 0.005) return { error: "El cobro supera el saldo pendiente de la cuota" };
  const now = new Date().toISOString();
  const targetStatus = newPaid >= target.amount - 0.005 ? "paid" : "pending";
  const { error } = await supabase
    .from("amortizations")
    .update({
      paid_amount: newPaid,
      itbis_retained: (target.itbis_retained ?? 0) + itbisRetained,
      status: targetStatus,
      paid_at: targetStatus === "paid" ? now : null
    })
    .eq("id", target.id);
  if (error) return { error: error.message };

  const allPaid = amortizations.every((a) => a.id === target.id ? targetStatus === "paid" : a.status === "paid");
  if (allPaid) await supabase.from("receivables").update({ status: "paid" }).eq("id", id).eq("dealer_id", dealerId);
  await logAudit({ action: "update", entity: "receivable", entityId: id, meta: { itbis_retained: itbisRetained }, dealerId });
  revalidatePath("/finance");
  revalidatePath("/ncf/declaraciones");
  return { success: "Recibo registrado" };
});
