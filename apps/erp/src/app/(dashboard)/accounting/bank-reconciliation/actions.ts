"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseBankStatementCsv } from "@/lib/bank-reconciliation";

type ImportBankStatementRpcSuccess = {
  success: string;
  importId: string;
  fileSha256: string;
  totalLines: number;
  skippedExistingLines: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isImportBankStatementRpcSuccess(
  value: unknown,
  expectedFileSha256: string,
  expectedLineCount: number
): value is ImportBankStatementRpcSuccess {
  if (!isRecord(value)) return false;
  return typeof value.success === "string"
    && value.success.trim().length > 0
    && typeof value.importId === "string"
    && value.importId.length > 0
    && value.fileSha256 === expectedFileSha256
    && typeof value.totalLines === "number"
    && Number.isSafeInteger(value.totalLines)
    && value.totalLines > 0
    && typeof value.skippedExistingLines === "number"
    && Number.isSafeInteger(value.skippedExistingLines)
    && value.skippedExistingLines >= 0
    && value.totalLines + value.skippedExistingLines === expectedLineCount;
}

export const importBankStatementAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim();
  const timezone = String(formData.get("timezone") ?? "America/Santo_Domingo").trim() || "America/Santo_Domingo";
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
      expectedCurrency: account.currency,
      byteLength: file.size
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Extracto CSV inválido" };
  }

  const admin = createSupabaseAdminClient();
  let rpcData: unknown = null;
  try {
    const { data, error } = await admin.rpc("import_bank_statement", {
      p_dealer_id: dealerId,
      p_bank_account_id: bankAccountId,
      p_file_name: file.name,
      p_file_content: content,
      p_currency: account.currency,
      p_timezone: timezone,
      p_imported_by: userId,
      p_lines: parsed.lines.map((line) => ({
        lineNo: line.lineNo,
        postedOn: line.postedOn,
        description: line.description,
        reference: line.reference,
        debitCents: line.debitCents,
        creditCents: line.creditCents,
        balanceCents: line.balanceCents,
        currency: line.currency,
        lineFingerprint: line.lineFingerprint
      }))
    });
    if (error) return { error: "No se pudo importar el extracto bancario." };
    rpcData = data;
  } catch {
    return { error: "No se pudo importar el extracto bancario." };
  }

  if (isRecord(rpcData) && typeof rpcData.error === "string" && rpcData.error.trim().length > 0) {
    return { error: rpcData.error };
  }
  if (!isImportBankStatementRpcSuccess(rpcData, parsed.fileSha256, parsed.lines.length)) {
    return { error: "No se pudo importar el extracto bancario." };
  }

  const { totalLines, skippedExistingLines, importId, fileSha256, success } = rpcData;

  await logAudit({
    action: "create",
    entity: "bank_statement_import",
    entityId: importId,
    meta: { bank_account_id: bankAccountId, total_lines: totalLines, skipped_existing_lines: skippedExistingLines, file_sha256: fileSha256 },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success };
});

export const matchBankLineAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  const transactionId = String(formData.get("transaction_id") ?? "").trim();
  const note = String(formData.get("review_note") ?? "").trim() || "Conciliación confirmada";
  if (!lineId || !transactionId) return { error: "Línea y transacción requeridas" };

  const admin = createSupabaseAdminClient();
  const [{ data: line }, { data: tx }] = await Promise.all([
    admin.from("bank_statement_lines").select("id, bank_account_id, status").eq("id", lineId).eq("dealer_id", dealerId).maybeSingle(),
    admin.from("transactions").select("id, bank_account_id, record_status").eq("id", transactionId).eq("dealer_id", dealerId).maybeSingle()
  ]);
  if (!line || line.status !== "unmatched") return { error: "La línea no está pendiente de conciliar" };
  if (!tx || tx.bank_account_id !== line.bank_account_id) return { error: "La transacción no pertenece a la misma cuenta bancaria" };
  if (tx.record_status !== "active") return { error: "No se puede conciliar una transacción anulada" };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("bank_statement_lines")
    .update({
      status: "matched",
      matched_transaction_id: transactionId,
      matched_by: userId,
      matched_at: now,
      reviewed_by: userId,
      reviewed_at: now,
      review_note: note
    })
    .eq("id", lineId)
    .eq("dealer_id", dealerId);
  if (error) {
    return { error: error.code === "23505" ? "Ese movimiento ya está conciliado con otra línea del extracto" : error.message };
  }

  await logAudit({
    action: "update",
    entity: "bank_statement_line",
    entityId: lineId,
    meta: { status: "matched", transaction_id: transactionId, note },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return { success: "Línea conciliada" };
});

export const discardBankLineAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const lineId = String(formData.get("line_id") ?? "").trim();
  const note = String(formData.get("review_note") ?? "").trim();
  if (!lineId) return { error: "Línea no encontrada" };
  if (!note) return { error: "Debe indicar el motivo del descarte" };

  const admin = createSupabaseAdminClient();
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

export const resolveDuplicateBankStatementMatchAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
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

export const reverseBankImportAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const importId = String(formData.get("import_id") ?? "").trim();
  const reason = String(formData.get("reversal_reason") ?? "").trim();
  if (!importId) return { error: "Importación no encontrada" };
  if (!reason) return { error: "Debe indicar el motivo del reverso" };

  const admin = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const { error: importError } = await admin
    .from("bank_statement_imports")
    .update({
      status: "reversed",
      reversed_by: userId,
      reversed_at: now,
      reversal_reason: reason
    })
    .eq("id", importId)
    .eq("dealer_id", dealerId)
    .neq("status", "reversed");
  if (importError) return { error: importError.message };

  await admin
    .from("bank_statement_lines")
    .update({ status: "reversed", reviewed_by: userId, reviewed_at: now, review_note: `Reverso: ${reason}` })
    .eq("import_id", importId)
    .eq("dealer_id", dealerId);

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

export const createBankChargeCreditFromLineAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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
