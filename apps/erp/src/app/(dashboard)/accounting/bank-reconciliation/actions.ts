"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseBankStatementCsv, splitNewStatementLines, type SupportedCurrency } from "@/lib/bank-reconciliation";
import { readPaginatedRows } from "@/lib/read-paginated-rows";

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
      expectedCurrency: account.currency as SupportedCurrency,
      byteLength: file.size
    });
  } catch (error) {
    return { error: error instanceof Error ? error.message : "Extracto CSV inválido" };
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = await admin
    .from("bank_statement_imports")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("bank_account_id", bankAccountId)
    .eq("file_sha256", parsed.fileSha256)
    .neq("status", "reversed")
    .maybeSingle();
  if (existing) {
    return { error: "Este extracto ya fue importado previamente para la cuenta seleccionada (SHA-256 duplicado)." };
  }

  // Un extracto con otros bytes (otra exportación, una línea en blanco) puede traer movimientos ya importados:
  // se comparan por contenido y solo entran los que la cuenta todavía no tiene.
  const postedDates = parsed.lines.map((line) => line.postedOn).sort();
  let existingLines: Array<{ posted_on: string; description: string; reference: string | null; debit_cents: number; credit_cents: number; currency: string }>;
  try {
    existingLines = await readPaginatedRows((from, to) => admin
      .from("bank_statement_lines")
      .select("posted_on, description, reference, debit_cents, credit_cents, currency")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .neq("status", "reversed")
      .gte("posted_on", postedDates[0]!)
      .lte("posted_on", postedDates[postedDates.length - 1]!)
      .order("posted_on")
      .order("id")
      .range(from, to));
  } catch (error) {
    return { error: error instanceof Error ? error.message : "No se pudieron comparar las líneas ya importadas" };
  }
  const { fresh, skipped } = splitNewStatementLines(parsed.lines, existingLines.map((row) => ({
    postedOn: row.posted_on,
    description: row.description,
    reference: row.reference,
    debitCents: Number(row.debit_cents),
    creditCents: Number(row.credit_cents),
    currency: row.currency
  })));
  if (fresh.length === 0) {
    return { error: "Todas las líneas de este extracto ya estaban importadas para la cuenta seleccionada." };
  }

  const { data: createdImport, error: importError } = await admin
    .from("bank_statement_imports")
    .insert({
      dealer_id: dealerId,
      bank_account_id: bankAccountId,
      file_name: file.name,
      file_sha256: parsed.fileSha256,
      currency: account.currency,
      timezone,
      total_lines: fresh.length,
      imported_by: userId
    })
    .select("id")
    .single();
  if (importError || !createdImport) {
    return { error: importError?.message ?? "No se pudo registrar la importación" };
  }

  const { error: linesError } = await admin.from("bank_statement_lines").insert(
    fresh.map((line) => ({
      dealer_id: dealerId,
      import_id: createdImport.id,
      bank_account_id: bankAccountId,
      line_no: line.lineNo,
      posted_on: line.postedOn,
      description: line.description,
      reference: line.reference,
      debit_cents: line.debitCents,
      credit_cents: line.creditCents,
      balance_cents: line.balanceCents,
      currency: line.currency,
      line_fingerprint: line.lineFingerprint
    }))
  );

  if (linesError) {
    await admin.from("bank_statement_imports").delete().eq("id", createdImport.id).eq("dealer_id", dealerId);
    return { error: linesError.message };
  }

  await logAudit({
    action: "create",
    entity: "bank_statement_import",
    entityId: createdImport.id,
    meta: { bank_account_id: bankAccountId, total_lines: fresh.length, skipped_existing_lines: skipped, file_sha256: parsed.fileSha256 },
    dealerId
  });
  revalidatePath("/accounting/bank-reconciliation");
  return {
    success: skipped > 0
      ? `Extracto importado (${fresh.length} líneas nuevas; ${skipped} ya estaban importadas)`
      : `Extracto importado (${fresh.length} líneas)`
  };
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
