"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

const ACCOUNT_TYPES = ["asset", "liability", "equity", "income", "expense"] as const;
const CURRENCIES = ["DOP", "USD"] as const;

function isIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export const createAccountingAccountAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "");
  const parentId = String(formData.get("parent_id") ?? "").trim() || null;
  if (!code) return { error: "Código requerido" };
  if (!name) return { error: "Nombre requerido" };
  if (!ACCOUNT_TYPES.includes(type as (typeof ACCOUNT_TYPES)[number])) return { error: "Tipo de cuenta inválido" };

  const supabase = await createSupabaseServerClient();
  if (parentId) {
    const { data: parent } = await supabase
      .from("accounting_accounts")
      .select("id")
      .eq("id", parentId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!parent) return { error: "Cuenta padre no encontrada" };
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("accounting_accounts")
    .insert({
      dealer_id: dealerId,
      code,
      name,
      type: type as (typeof ACCOUNT_TYPES)[number],
      parent_id: parentId,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "accounting_account", entityId: data.id, meta: { code }, dealerId });
  revalidatePath("/accounting");
  return { success: "Cuenta contable creada" };
});

export const createAccountingPeriodAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  if (!name) return { error: "Nombre requerido" };
  if (!isIsoDate(startsOn) || !isIsoDate(endsOn)) return { error: "Fechas inválidas" };
  if (endsOn < startsOn) return { error: "La fecha final debe ser posterior a la inicial" };

  const { data, error } = await createSupabaseAdminClient()
    .from("accounting_periods")
    .insert({ dealer_id: dealerId, name, starts_on: startsOn, ends_on: endsOn })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "accounting_period", entityId: data.id, dealerId });
  revalidatePath("/accounting");
  return { success: "Período contable creado" };
});

export const closeAccountingPeriodAction = withPermission("finance", async (formData: FormData, _dealerId: string) => {
  const periodId = String(formData.get("period_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!periodId) return { error: "Período no encontrado" };
  if (!reason) return { error: "Motivo de cierre requerido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("close_accounting_period", { p_period_id: periodId, p_reason: reason });
  if (error) return { error: error.message };

  revalidatePath("/accounting");
  return { success: "Período cerrado" };
});

export const reopenAccountingPeriodAction = withPermission("finance", async (formData: FormData, _dealerId: string) => {
  const periodId = String(formData.get("period_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!periodId) return { error: "Período no encontrado" };
  if (!reason) return { error: "Motivo de reapertura requerido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reopen_accounting_period", { p_period_id: periodId, p_reason: reason });
  if (error) return { error: error.message };

  revalidatePath("/accounting");
  return { success: "Período reabierto" };
});

export const createJournalEntryAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const entryDate = String(formData.get("entry_date") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const debitAccountId = String(formData.get("debit_account_id") ?? "");
  const creditAccountId = String(formData.get("credit_account_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const currency = String(formData.get("currency") ?? "DOP");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0);

  if (!isIsoDate(entryDate)) return { error: "Fecha inválida" };
  if (!description) return { error: "Descripción requerida" };
  if (!debitAccountId || !creditAccountId) return { error: "Selecciona las cuentas del asiento" };
  if (debitAccountId === creditAccountId) return { error: "Las cuentas deben ser diferentes" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Importe inválido" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  const rate = currency === "USD" ? exchangeRate : 1;
  if (!Number.isFinite(rate) || rate <= 0) return { error: "Tasa de cambio requerida" };
  const baseAmount = round2(amount * rate);

  const supabase = await createSupabaseServerClient();
  const payload = {
    entry_date: entryDate,
    description,
    lines: [
      { account_id: debitAccountId, debit: amount, credit: 0, currency, base_debit: baseAmount, base_credit: 0, exchange_rate: currency === "USD" ? rate : null },
      { account_id: creditAccountId, debit: 0, credit: amount, currency, base_debit: 0, base_credit: baseAmount, exchange_rate: currency === "USD" ? rate : null }
    ]
  };
  const { data: entryId, error } = await supabase.rpc("create_journal_entry", { p_dealer_id: dealerId, p_entry: payload });
  if (error || !entryId) return { error: error?.message ?? "No se pudo crear el asiento" };

  await logAudit({ action: "create", entity: "journal_entry", entityId: entryId, meta: { entry_date: entryDate, currency, amount }, dealerId });
  revalidatePath("/accounting");
  return { success: "Asiento creado en borrador" };
});

export const postJournalEntryAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  if (!entryId) return { error: "Asiento no encontrado" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("post_journal_entry", { p_entry_id: entryId });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "journal_entry", entityId: entryId, meta: { to: "posted" }, dealerId });
  revalidatePath("/accounting");
  return { success: "Asiento contabilizado" };
});

export const saveAccountingPostingRuleAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const eventType = String(formData.get("event_type") ?? "").trim();
  const role = String(formData.get("role") ?? "").trim();
  const accountId = String(formData.get("account_id") ?? "").trim();
  if (!eventType || !role || !accountId) return { error: "Selecciona evento, rol y cuenta" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("save_accounting_posting_rules", {
    p_dealer_id: dealerId,
    p_rows: [{ event_type: eventType, role, account_id: accountId }]
  });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "accounting_posting_rule", entityId: `${eventType}:${role}`, meta: { account_id: accountId }, dealerId });
  revalidatePath("/accounting");
  return { success: "Regla guardada" };
});

export const retryAccountingEventAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const eventId = String(formData.get("event_id") ?? "");
  if (!eventId) return { error: "Evento no encontrado" };

  const admin = createSupabaseAdminClient();
  const { data: entryId, error } = await admin.rpc("process_accounting_event", { p_outbox_id: eventId });
  if (error) return { error: error.message };
  if (!entryId) {
    const { data: event } = await admin.from("accounting_event_outbox").select("last_error").eq("id", eventId).eq("dealer_id", dealerId).maybeSingle();
    return { error: event?.last_error ?? "El evento sigue fallando; revisa las reglas y el período" };
  }

  await logAudit({ action: "create", entity: "journal_entry", entityId: entryId, meta: { from_event: eventId }, dealerId });
  revalidatePath("/accounting");
  return { success: "Evento contabilizado" };
});

export const reverseJournalEntryAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  const reversalDate = String(formData.get("reversal_date") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!entryId) return { error: "Asiento no encontrado" };
  if (!isIsoDate(reversalDate)) return { error: "Fecha de reverso inválida" };
  if (!reason) return { error: "Motivo del reverso requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: reversalId, error } = await supabase.rpc("reverse_journal_entry", {
    p_entry_id: entryId,
    p_date: reversalDate,
    p_reason: reason
  });
  if (error || !reversalId) return { error: error?.message ?? "No se pudo reversar el asiento" };

  await logAudit({ action: "create", entity: "journal_entry", entityId: reversalId, meta: { reversal_of: entryId, reason }, dealerId });
  revalidatePath("/accounting");
  return { success: "Asiento reversado" };
});
