"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseBankStatementCsv, type StatementDateFormat, type SupportedCurrency } from "@/lib/bank-reconciliation";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_FACING_CODES = new Set(["23514", "42501", "P0002", "22023", "23505"]);

function reconciliationErrorMessage(error: { code?: string | null; message?: string | null }, fallback: string): string {
  if (error.code && USER_FACING_CODES.has(error.code) && error.message) return error.message;
  return fallback;
}

export const importBankStatementAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const timezone = String(formData.get("timezone") ?? "America/Santo_Domingo").trim() || "America/Santo_Domingo";
  const dateFormatRaw = String(formData.get("date_format") ?? "auto").trim();
  const dateFormat: StatementDateFormat = dateFormatRaw === "dmy" || dateFormatRaw === "mdy" ? dateFormatRaw : "auto";
  const file = formData.get("file") as File | null;
  if (!bankAccountId) return { error: "Cuenta bancaria requerida" };
  if (!file || file.size === 0) return { error: "Debe seleccionar un archivo CSV" };

  const supabase = await createSupabaseServerClient();
  const { data: account } = await supabase
    .from("bank_accounts")
    .select("id, currency")
    .eq("id", bankAccountId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!account) return { error: "Cuenta bancaria no encontrada" };

  const content = await file.text();
  let parsed;
  try {
    parsed = parseBankStatementCsv({
      content,
      expectedCurrency: account.currency as SupportedCurrency,
      byteLength: file.size,
      dateFormat
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Extracto CSV inválido" };
  }

  const admin = createSupabaseAdminClient();
  const { data: createdImportId, error } = await admin.rpc("import_bank_statement_atomic", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_bank_account_id: bankAccountId,
    p_file_name: file.name,
    p_file_sha256: parsed.fileSha256,
    p_timezone: timezone,
    p_lines: parsed.lines.map((line) => ({
      line_no: line.lineNo,
      posted_on: line.postedOn,
      description: line.description,
      reference: line.reference,
      debit_cents: line.debitCents,
      credit_cents: line.creditCents,
      balance_cents: line.balanceCents,
      line_fingerprint: line.lineFingerprint
    }))
  });
  if (error || !createdImportId) {
    if (error?.code === "23505") {
      return { error: "Este extracto ya fue importado previamente para la cuenta seleccionada." };
    }
    if (error?.code === "P0003") {
      return { error: "El extracto no contiene líneas nuevas para importar." };
    }
    return { error: reconciliationErrorMessage(error ?? {}, "No se pudo importar el extracto bancario.") };
  }

  let totalLines: number | null = null;
  try {
    const { data, error: countError } = await admin
      .from("bank_statement_imports")
      .select("total_lines")
      .eq("id", createdImportId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!countError && data && Number.isSafeInteger(data.total_lines) && data.total_lines >= 0) {
      totalLines = data.total_lines;
    }
  } catch {
    // The import is committed; a failed count lookup must not suggest retrying it.
  }

  await logAudit({
    action: "create",
    entity: "bank_statement_import",
    entityId: createdImportId,
    meta: {
      bank_account_id: bankAccountId,
      ...(totalLines === null ? {} : { total_lines: totalLines }),
      file_sha256: parsed.fileSha256
    },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  if (totalLines === null) return { success: "Extracto importado." };

  const skippedLines = Math.max(0, parsed.lines.length - totalLines);
  return {
    success: skippedLines > 0
      ? `Extracto importado (${totalLines} ${totalLines === 1 ? "nueva" : "nuevas"}; ${skippedLines} ${skippedLines === 1 ? "omitida" : "omitidas"} por duplicado)`
      : `Extracto importado (${totalLines} ${totalLines === 1 ? "línea" : "líneas"})`
  };
});

export const matchBankLineAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const rawLines = [
    ...formData.getAll("line_ids").map((v) => String(v)),
    ...String(formData.get("line_id") ?? "").split(",")
  ].map((s) => s.trim()).filter((s) => UUID_RE.test(s));
  const rawTxs = [
    ...formData.getAll("transaction_ids").map((v) => String(v)),
    ...String(formData.get("transaction_id") ?? "").split(",")
  ].map((s) => s.trim()).filter((s) => UUID_RE.test(s));
  const lineIds = [...new Set(rawLines)];
  const transactionIds = [...new Set(rawTxs)];
  const note = String(formData.get("review_note") ?? "").trim() || "Conciliación confirmada";
  if (lineIds.length === 0 || transactionIds.length === 0) return { error: "Línea y transacción requeridas" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("match_bank_statement_lines", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_line_ids: lineIds,
    p_transaction_ids: transactionIds,
    p_note: note
  });
  if (error) {
    return { error: reconciliationErrorMessage(error, "No se pudo conciliar la selección.") };
  }

  await logAudit({
    action: "update",
    entity: "bank_statement_line",
    entityId: lineIds[0],
    meta: { status: "matched", line_ids: lineIds, transaction_ids: transactionIds, note },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: lineIds.length > 1 || transactionIds.length > 1 ? "Emparejamiento múltiple conciliado" : "Línea conciliada" };
});

export const unmatchBankLineAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!UUID_RE.test(lineId)) return { error: "Línea inválida" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("unmatch_bank_statement_line", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_line_id: lineId,
    p_reason: reason
  });
  if (error) {
    return { error: reconciliationErrorMessage(error, "No se pudo deshacer la línea.") };
  }

  await logAudit({
    action: "update",
    entity: "bank_statement_line",
    entityId: lineId,
    meta: { status: "unmatched", reason },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: "Línea devuelta a pendiente" };
});

export const discardBankLineAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  const note = String(formData.get("review_note") ?? "").trim();
  if (!lineId) return { error: "Línea no encontrada" };
  if (!note) return { error: "Debe indicar el motivo del descarte" };

  const admin = createSupabaseAdminClient();
  const { data: line } = await admin
    .from("bank_statement_lines")
    .select("id, bank_account_id, posted_on, status")
    .eq("id", lineId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!line || line.status !== "unmatched") return { error: "La línea no está pendiente" };
  const periodMonth = line.posted_on.slice(0, 7);
  const { data: closedRec } = await admin
    .from("bank_reconciliations")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("bank_account_id", line.bank_account_id)
    .eq("period_month", periodMonth)
    .eq("status", "closed")
    .maybeSingle();
  if (closedRec) {
    return { error: `La conciliación de ${periodMonth} está cerrada; reábrela antes de modificar líneas de ese mes.` };
  }

  const now = new Date().toISOString();
  const { error } = await admin
    .from("bank_statement_lines")
    .update({
      status: "discarded",
      reviewed_by: userId,
      reviewed_at: now,
      review_note: note
    })
    .eq("id", lineId)
    .eq("dealer_id", dealerId)
    .eq("status", "unmatched");
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "bank_statement_line",
    entityId: lineId,
    meta: { status: "discarded", note },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: "Línea descartada con motivo registrado" };
});

export const resolveDuplicateBankStatementMatchAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lineId)) {
    return { error: "Identificador de línea inválido" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("resolve_duplicate_bank_statement_match", {
    p_dealer_id: dealerId,
    p_line_id: lineId
  });
  if (error) {
    if (error.code === "55P03") return { error: "La línea está siendo procesada. Inténtalo de nuevo." };
    if (error.code === "55000") return { error: "El grupo ya no tiene duplicados que resolver." };
    return { error: "No se pudo resolver el duplicado. Inténtalo de nuevo." };
  }

  revalidatePath("/accounting/bank-reconciliation");
  return { success: `Duplicado resuelto; ${data} ${data === 1 ? "línea liberada" : "líneas liberadas"}` };
});

export const reverseBankImportAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const importId = String(formData.get("import_id") ?? "").trim();
  const reason = String(formData.get("reversal_reason") ?? "").trim();
  if (!UUID_RE.test(importId)) return { error: "Importación no encontrada" };
  if (reason.length < 3) return { error: "Debe indicar el motivo del reverso" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("reverse_bank_statement_import_atomic", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_import_id: importId,
    p_reason: reason
  });
  if (error) return { error: reconciliationErrorMessage(error, "No se pudo revertir la importación.") };

  await logAudit({
    action: "update",
    entity: "bank_statement_import",
    entityId: importId,
    meta: { status: "reversed", reason },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: "Importación revertida" };
});

export const closeBankReconciliationAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const periodMonth = String(formData.get("period_month") ?? "").trim();
  const cutoffDate = String(formData.get("cutoff_date") ?? "").trim();
  const statementRaw = String(formData.get("statement_balance") ?? "").trim();
  if (!UUID_RE.test(bankAccountId)) return { error: "Cuenta bancaria requerida" };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) return { error: "Mes inválido" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoffDate)) return { error: "Fecha de corte inválida" };

  let statementCents: number | null = null;
  if (statementRaw) {
    const num = Number(statementRaw);
    if (!Number.isFinite(num)) return { error: "Saldo bancario inválido" };
    statementCents = Math.round(num * 100);
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("close_bank_reconciliation", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_bank_account_id: bankAccountId,
    p_period_month: periodMonth,
    p_cutoff_date: cutoffDate,
    p_statement_balance_cents: statementCents
  });
  if (error) return { error: reconciliationErrorMessage(error, "No se pudo cerrar la conciliación del mes.") };

  await logAudit({
    action: "update",
    entity: "bank_reconciliation",
    entityId: bankAccountId,
    meta: { status: "closed", period_month: periodMonth, cutoff_date: cutoffDate },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: `Conciliación de ${periodMonth} cerrada` };
});

export const reopenBankReconciliationAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const periodMonth = String(formData.get("period_month") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_RE.test(bankAccountId)) return { error: "Cuenta bancaria requerida" };
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) return { error: "Mes inválido" };
  if (reason.length < 5) return { error: "Indica un motivo de reapertura de al menos cinco caracteres" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("reopen_bank_reconciliation", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_bank_account_id: bankAccountId,
    p_period_month: periodMonth,
    p_reason: reason
  });
  if (error) return { error: reconciliationErrorMessage(error, "No se pudo reabrir la conciliación.") };

  await logAudit({
    action: "update",
    entity: "bank_reconciliation",
    entityId: bankAccountId,
    meta: { status: "open", period_month: periodMonth, reason },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: `Conciliación de ${periodMonth} reabierta` };
});

export const createBankChargeCreditFromLineAction = withPermission("finance.bank_reconciliation", async (formData: FormData, dealerId: string, userId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(lineId)) {
    return { error: "Identificador de línea inválido" };
  }
  const conceptIdRaw = String(formData.get("concept_id") ?? "").trim();
  const conceptId = conceptIdRaw && conceptIdRaw !== "__none" ? conceptIdRaw : null;
  const counterparty = String(formData.get("counterparty") ?? "").trim().slice(0, 120) || null;
  const ncf = String(formData.get("ncf") ?? "").trim().toUpperCase() || null;
  if (ncf && (ncf.length < 8 || ncf.length > 30)) {
    return { error: "El NCF debe tener entre 8 y 30 caracteres" };
  }
  const note = String(formData.get("note") ?? "").trim().slice(0, 500) || null;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("create_bank_charge_credit_from_line", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_line_id: lineId,
    p_concept_id: conceptId,
    p_counterparty: counterparty,
    p_ncf: ncf,
    p_note: note
  });
  if (error || !data) {
    return { error: error?.message ?? "No se pudo registrar el cargo o crédito bancario" };
  }

  await logAudit({
    action: "create",
    entity: "transaction",
    entityId: data.transaction_id,
    meta: { source: "bank_statement_line", line_id: lineId, document_kind: data.document_kind, posted: data.posted },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  revalidatePath("/finance");
  revalidatePath(`/finance/movements/${data.transaction_id}`);

  const label = data.document_kind === "bank_charge" ? "Cargo bancario" : "Crédito bancario";
  if (data.posted) return { success: `${label} registrado, conciliado y contabilizado` };

  // No se contabilizó: se dice por qué (sin concepto o concepto sin cuenta) y cómo resolverlo, sin pedir registrarlo de nuevo.
  let reason = "no elegiste un concepto";
  let nextStep = "Usa «Contabilizar» en el movimiento desde Finanzas y elige la cuenta contable.";
  if (conceptId) {
    nextStep = "Asígnale la cuenta en Contabilidad › Conceptos y usa «Contabilizar» en el movimiento desde Finanzas.";
    const { data: concept } = await admin
      .from("transaction_concepts")
      .select("name")
      .eq("id", conceptId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    reason = concept?.name
      ? `el concepto «${concept.name}» aún no tiene cuenta contable asignada`
      : "el concepto elegido aún no tiene cuenta contable asignada";
  }
  return {
    success: `${label} registrado y conciliado, pero sin asiento: ${reason}. ${nextStep} No es necesario volver a registrarlo.`
  };
});
