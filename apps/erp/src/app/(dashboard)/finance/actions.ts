"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@eltanque/database";
import { currentDealerId, getSession, logAudit } from "@eltanque/auth";
import type { ActionResult } from "@/lib/use-toast-action";

export async function createBankAccountAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function createTransactionAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function createCashBoxAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function createPayableAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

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
}

export async function settlePayableAction(formData: FormData): Promise<void> {
  const dealerId = await currentDealerId();
  if (!dealerId) return;
  const id = String(formData.get("payable_id") ?? "");
  if (!id) return;

  const supabase = await createSupabaseServerClient();
  await supabase.from("payables").update({ status: "paid", paid_at: new Date().toISOString() }).eq("id", id).eq("dealer_id", dealerId);
  await logAudit({ action: "status_change", entity: "payable", entityId: id, dealerId });
  revalidatePath("/finance");
}

export async function registerReceiptAction(formData: FormData): Promise<void> {
  const dealerId = await currentDealerId();
  if (!dealerId) return;
  const id = String(formData.get("receivable_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  if (!id || amount <= 0) return;

  const supabase = await createSupabaseServerClient();
  const { data: amortizations } = await supabase
    .from("amortizations")
    .select("id, amount, paid_amount, status")
    .eq("receivable_id", id)
    .order("due_date");
  if (!amortizations?.length) return;

  const target = amortizations.find((a) => a.status !== "paid");
  if (!target) return;

  const newPaid = (target.paid_amount ?? 0) + amount;
  const now = new Date().toISOString();
  const targetStatus = newPaid >= target.amount - 0.005 ? "paid" : "pending";
  await supabase
    .from("amortizations")
    .update({ paid_amount: newPaid, status: targetStatus, paid_at: targetStatus === "paid" ? now : null })
    .eq("id", target.id);

  const allPaid = amortizations.every((a) => a.id === target.id ? targetStatus === "paid" : a.status === "paid");
  if (allPaid) await supabase.from("receivables").update({ status: "paid" }).eq("id", id).eq("dealer_id", dealerId);
  await logAudit({ action: "update", entity: "receivable", entityId: id, dealerId });
  revalidatePath("/finance");
}
