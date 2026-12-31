"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import type { AccountingCloseRequirement, AccountingPeriodClosePreview } from "@/lib/accounting-close-requirements";
import { createSupabaseServerClient, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import {
  parseAccountingAuxiliaryCsv,
  parseAccountingOpeningCsv,
  type AccountingImportIssue
} from "@/lib/accounting-imports";
import { withPermission } from "@/lib/server-action";
import { rolesForEventType } from "@/lib/accounting-posting";
import { formatRecoveryResult, isAccountingRecoveryResult, type AccountingRecoveryResult } from "@/lib/accounting-recovery";
import { accountingFailureMessage, accountingFailureReason } from "@/lib/journal-query";
import { FINANCE_MOVEMENT_REVERSAL_MESSAGE, isFinanceMovementSource, isPettyCashSource, pettyCashReversalMessage } from "@/lib/journal-source";

type AccountType = "asset" | "liability" | "equity" | "income" | "expense";
const ACCOUNT_GROUPS = ["asset", "liability", "equity", "income", "expense", "cost", "order"] as const;
const CASH_FLOW_CATEGORIES = ["cash", "operating", "investing", "financing", "none"] as const;
const CURRENCIES = ["DOP", "USD"] as const;

type AccountGroup = (typeof ACCOUNT_GROUPS)[number];
type CashFlowCategory = (typeof CASH_FLOW_CATEGORIES)[number];

function accountTypeForGroup(group: AccountGroup): AccountType {
  if (group === "order") return "asset";
  if (group === "cost") return "expense";
  return group;
}

function isIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

// El mismo número de documento puede repetirse a propósito (p. ej. el ingreso y el costo de
// una factura), así que solo se avisa: no se bloquea el guardado.
async function duplicateDocumentNotice(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  documentNumber: string,
  entryId: string
) {
  if (!documentNumber) return "";
  const { data, error } = await supabase
    .from("journal_entries")
    .select("entry_no")
    .eq("dealer_id", dealerId)
    .eq("document_number", documentNumber)
    .is("reversal_of", null)
    .neq("id", entryId)
    .order("entry_no", { ascending: true })
    .limit(4);
  if (error) return ". El asiento sí se guardó, pero no se pudo verificar si el documento está duplicado; no vuelvas a guardarlo.";
  const numbers = Array.isArray(data) ? data.map((row) => row.entry_no) : [];
  if (numbers.length === 0) return "";
  const shown = numbers.slice(0, 3).map((n) => `#${n}`).join(", ");
  return `. Aviso: el documento «${documentNumber}» ya aparece en ${numbers.length === 1 ? "el asiento" : "los asientos"} ${shown}${numbers.length > 3 ? " y otros" : ""}. Revisa que no sea un duplicado.`;
}

const MAX_IMPORT_BYTES = 2 * 1024 * 1024;

function importError(issues: AccountingImportIssue[]) {
  return issues.slice(0, 20).map((issue) => `Línea ${issue.line}: ${issue.message}`).join("\n")
    + (issues.length > 20 ? `\n… y ${issues.length - 20} errores más.` : "");
}

function fileKey(dealerId: string, scope: string, fileBytes: Uint8Array) {
  return createHash("sha256")
    .update(dealerId)
    .update(":")
    .update(scope)
    .update(":")
    .update(fileBytes)
    .digest("hex");
}

function isCsvFile(file: FormDataEntryValue | null): file is File {
  return file instanceof File && file.size > 0 && file.size <= MAX_IMPORT_BYTES;
}

export const importAccountingOpeningAction = withPermission("accounting.opening", async (formData: FormData, dealerId: string, userId: string) => {
  const file = formData.get("file");
  const cutDate = String(formData.get("cut_date") ?? "");
  if (!isCsvFile(file)) return { error: "Selecciona un CSV de hasta 2 MB." };
  if (!isIsoDate(cutDate)) return { error: "Fecha de corte inválida." };

  const supabase = await createSupabaseServerClient();
  const { data: accounts, error: accountsError } = await supabase
    .from("accounting_accounts")
    .select("id, code, is_active, is_postable")
    .eq("dealer_id", dealerId);
  if (accountsError) return { error: `No se pudo leer el catálogo: ${accountsError.message}` };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseAccountingOpeningCsv(new TextDecoder().decode(bytes), accounts ?? []);
  if (parsed.errors.length > 0) return { error: importError(parsed.errors) };
  if (parsed.rows.length === 0) return { error: "El archivo no contiene líneas de apertura." };

  const { data: entryId, error } = await createSupabaseAdminClient().rpc("import_accounting_opening", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_cut_date: cutDate,
    p_lines: parsed.rows as unknown as Json,
    p_idempotency_key: fileKey(dealerId, cutDate, bytes)
  });
  if (error || !entryId) return { error: `No se importó la apertura: ${error?.message ?? "sin asiento resultante"}` };

  await logAudit({
    action: "create",
    entity: "accounting_opening_import",
    entityId: entryId,
    meta: { cut_date: cutDate, count: parsed.rows.length, source: file.name },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/reports");
  return { success: `Apertura importada: ${parsed.rows.length} línea(s)` };
});

export const importAccountingAuxiliariesAction = withPermission("accounting.opening", async (formData: FormData, dealerId: string, userId: string) => {
  const file = formData.get("file");
  const periodId = String(formData.get("period_id") ?? "");
  if (!isCsvFile(file)) return { error: "Selecciona un CSV de hasta 2 MB." };
  if (!periodId) return { error: "Selecciona un período abierto." };

  const supabase = await createSupabaseServerClient();
  const { data: period, error: periodError } = await supabase
    .from("accounting_periods")
    .select("id, ends_on, status")
    .eq("dealer_id", dealerId)
    .eq("id", periodId)
    .maybeSingle();
  if (periodError || !period) return { error: `No se encontró el período: ${periodError?.message ?? ""}` };
  if (period.status !== "open") return { error: "Solo se pueden importar auxiliares a un período abierto." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const parsed = parseAccountingAuxiliaryCsv(new TextDecoder().decode(bytes));
  if (parsed.errors.length > 0) return { error: importError(parsed.errors) };

  const { data: importId, error } = await createSupabaseAdminClient().rpc("import_accounting_auxiliaries", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_period_id: period.id,
    p_cut_date: period.ends_on,
    p_lines: parsed.rows as unknown as Json,
    p_idempotency_key: fileKey(dealerId, `${period.id}:${period.ends_on}`, bytes)
  });
  if (error || !importId) return { error: `No se importaron los auxiliares: ${error?.message ?? "sin importación resultante"}` };

  await logAudit({
    action: "create",
    entity: "accounting_auxiliary_import",
    entityId: importId,
    meta: { period_id: period.id, cut_date: period.ends_on, count: parsed.rows.length, source: file.name },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/reconciliation");
  return { success: `Auxiliares importados al ${period.ends_on}: ${parsed.rows.length} línea(s)` };
});

const ACCOUNT_GROUP_LABELS: Record<string, string> = {
  asset: "Activo",
  liability: "Pasivo",
  equity: "Patrimonio",
  income: "Ingreso",
  expense: "Gasto",
  cost: "Costo",
  order: "De orden"
};

// Una cuenta cuelga de otra del mismo grupo: mezclar grupos descuadra los estados financieros.
function parentGroupMismatch(parent: { code: string; name: string; group_key?: string | null; type?: string | null }, childGroup: string): string | null {
  const parentGroup = parent.group_key ?? parent.type ?? "";
  if (parentGroup === childGroup) return null;
  const label = (group: string) => ACCOUNT_GROUP_LABELS[group] ?? group;
  return `La cuenta padre ${parent.code} · ${parent.name} es de tipo ${label(parentGroup)} y esta cuenta es de tipo ${label(childGroup)}. ` +
    "Una cuenta debe colgar de otra del mismo tipo.";
}

export const createAccountingAccountAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const rawGroup = String(formData.get("group_key") ?? formData.get("type") ?? "").trim();
  const parentValue = String(formData.get("parent_id") ?? "").trim();
  const parentId = parentValue && parentValue !== "none" ? parentValue : null;
  const isPostable = formData.get("is_postable") !== "false";
  const rawCashFlow = String(formData.get("cash_flow_category") ?? "none").trim();
  const rawIsCurrent = formData.get("is_current");
  if (!code) return { error: "Código requerido" };
  if (!name) return { error: "Nombre requerido" };
  if (!ACCOUNT_GROUPS.includes(rawGroup as AccountGroup)) return { error: "Tipo de cuenta inválido" };
  if (!CASH_FLOW_CATEGORIES.includes(rawCashFlow as CashFlowCategory)) return { error: "Clasificación de flujo de efectivo inválida" };

  const groupKey = rawGroup as AccountGroup;
  const type = accountTypeForGroup(groupKey);
  const isCurrent = groupKey === "asset" || groupKey === "liability"
    ? rawIsCurrent !== "false"
    : null;

  const supabase = await createSupabaseServerClient();
  if (parentId) {
    const { data: parent } = await supabase
      .from("accounting_accounts")
      .select("id, code, name, type, group_key")
      .eq("id", parentId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!parent) return { error: "Cuenta padre no encontrada" };
    const groupError = parentGroupMismatch(parent, groupKey);
    if (groupError) return { error: groupError };
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("accounting_accounts")
    .insert({
      dealer_id: dealerId,
      code,
      name,
      type,
      group_key: groupKey,
      parent_id: parentId,
      is_postable: isPostable,
      is_current: isCurrent,
      cash_flow_category: rawCashFlow as CashFlowCategory,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) {
    // unique (dealer_id, code): el error de Postgres no le sirve a un contador.
    if (error.code === "23505") return { error: `Ya existe una cuenta con el código ${code} en el catálogo. Usa otro código.` };
    return { error: error.message };
  }

  await logAudit({
    action: "create",
    entity: "accounting_account",
    entityId: data.id,
    meta: { code, group_key: groupKey, is_current: isCurrent, cash_flow_category: rawCashFlow },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/catalog");
  revalidatePath("/accounting/concepts");
  revalidatePath("/accounting/reports");
  revalidatePath("/finance");
  // Con la cuenta nueva el formulario que la pidió (alta rápida) la agrega a su selector sin recargar la página.
  return { success: "Cuenta contable creada", account: { id: data.id, code, name } };
});

export const updateAccountingAccountAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const accountId = String(formData.get("account_id") ?? "").trim();
  const name = formData.has("name") ? String(formData.get("name") ?? "").trim() : undefined;
  const parentValue = String(formData.get("parent_id") ?? "").trim();
  const parentId = formData.has("parent_id") ? (parentValue && parentValue !== "none" ? parentValue : null) : undefined;
  const postableValue = formData.get("is_postable");
  const activeValue = formData.get("is_active");
  const currentValue = formData.get("is_current");
  const cashFlowValue = formData.has("cash_flow_category") ? String(formData.get("cash_flow_category") ?? "").trim() : undefined;
  if (!accountId) return { error: "Cuenta no encontrada" };
  if (name !== undefined && !name) return { error: "Nombre requerido" };
  if (postableValue !== null && postableValue !== "true" && postableValue !== "false") return { error: "Valor de cuenta imputable inválido" };
  if (activeValue !== null && activeValue !== "true" && activeValue !== "false") return { error: "Estado de cuenta inválido" };
  if (currentValue !== null && currentValue !== "true" && currentValue !== "false") return { error: "Valor de corriente inválido" };
  if (cashFlowValue !== undefined && !CASH_FLOW_CATEGORIES.includes(cashFlowValue as CashFlowCategory)) {
    return { error: "Clasificación de flujo de efectivo inválida" };
  }

  const updates: Record<string, string | boolean | null> = {};
  if (name !== undefined) updates.name = name;
  if (parentId !== undefined) updates.parent_id = parentId;
  if (postableValue !== null) updates.is_postable = postableValue === "true";
  if (activeValue !== null) updates.is_active = activeValue === "true";
  if (cashFlowValue !== undefined) updates.cash_flow_category = cashFlowValue;

  const supabase = await createSupabaseServerClient();
  let own: { type: string; group_key?: string | null; parent_id: string | null } | null = null;
  if (parentId) {
    const { data: parent } = await supabase
      .from("accounting_accounts")
      .select("id, code, name, type, group_key")
      .eq("id", parentId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!parent) return { error: "Cuenta padre no encontrada" };
    const { data: ownRow } = await supabase
      .from("accounting_accounts")
      .select("type, group_key, parent_id")
      .eq("id", accountId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (!ownRow) return { error: "Cuenta no encontrada" };
    own = ownRow;
    // Solo se valida si el padre cambia: editar el nombre de una cuenta con un padre heredado de otro tipo no debe bloquearse.
    const ownGroup = ownRow.group_key ?? ownRow.type;
    const groupError = ownRow.parent_id === parentId ? null : parentGroupMismatch(parent, ownGroup);
    if (groupError) return { error: groupError };
  }

  if (currentValue !== null) {
    if (!own) {
      const { data: ownRow } = await supabase
        .from("accounting_accounts")
        .select("type, group_key, parent_id")
        .eq("id", accountId)
        .eq("dealer_id", dealerId)
        .maybeSingle();
      if (!ownRow) return { error: "Cuenta no encontrada" };
      own = ownRow;
    }
    const ownGroup = own.group_key ?? own.type;
    if (ownGroup === "asset" || ownGroup === "liability") {
      updates.is_current = currentValue === "true";
    }
  }
  if (Object.keys(updates).length === 0) return { error: "No hay cambios para guardar" };

  const { data, error } = await createSupabaseAdminClient()
    .from("accounting_accounts")
    .update(updates)
    .eq("id", accountId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.message.includes("No se puede desactivar una cuenta usada por una regla")) {
      return { error: "No se puede desactivar esta cuenta porque una regla de contabilización la utiliza." };
    }
    if (error.message.includes("No se puede cambiar el código")) {
      return { error: "No se puede cambiar el código, tipo o grupo de una cuenta que ya tiene movimientos." };
    }
    return { error: error.message };
  }
  if (!data) return { error: "Cuenta no encontrada" };

  await logAudit({ action: "update", entity: "accounting_account", entityId: accountId, meta: updates, dealerId, actorId: userId });
  revalidatePath("/accounting");
  revalidatePath("/accounting/catalog");
  revalidatePath("/accounting/reports");
  return { success: "Cuenta contable actualizada" };
});

export const cloneAccountingAccountAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const sourceAccountId = String(formData.get("source_account_id") ?? "").trim();
  const code = String(formData.get("code") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!sourceAccountId) return { error: "Cuenta origen requerida" };
  if (!code) return { error: "Código nuevo requerido" };
  if (!name) return { error: "Nombre nuevo requerido" };

  const { error } = await createSupabaseAdminClient().rpc("clone_accounting_account", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_source_account_id: sourceAccountId,
    p_new_code: code,
    p_new_name: name
  });
  if (error) {
    if (error.code === "23505") return { error: `Ya existe una cuenta con el código ${code} en el catálogo. Usa otro código.` };
    return { error: error.message };
  }

  revalidatePath("/accounting");
  revalidatePath("/accounting/catalog");
  revalidatePath("/accounting/reports");
  return { success: `Cuenta ${code} · ${name} clonada` };
});

export const createAccountingPeriodAction = withPermission("accounting.periods", async (formData: FormData, dealerId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  const startsOn = String(formData.get("starts_on") ?? "");
  const endsOn = String(formData.get("ends_on") ?? "");
  const isAdjustment = formData.get("is_adjustment") === "true" || formData.get("is_adjustment") === "on";
  const scheduledOpenOn = String(formData.get("scheduled_open_on") ?? "").trim() || null;
  const scheduledCloseOn = String(formData.get("scheduled_close_on") ?? "").trim() || null;
  if (!name) return { error: "Nombre requerido" };
  if (!isIsoDate(startsOn) || !isIsoDate(endsOn)) return { error: "Fechas inválidas" };
  if (endsOn < startsOn) return { error: "La fecha final debe ser posterior a la inicial" };
  if (scheduledOpenOn && !isIsoDate(scheduledOpenOn)) return { error: "Fecha programada de apertura inválida" };
  if (scheduledCloseOn && !isIsoDate(scheduledCloseOn)) return { error: "Fecha programada de cierre inválida" };
  if (scheduledOpenOn && scheduledCloseOn && scheduledCloseOn < scheduledOpenOn) {
    return { error: "La fecha programada de cierre debe ser posterior a la de apertura" };
  }

  const { data, error } = await createSupabaseAdminClient()
    .from("accounting_periods")
    .insert({
      dealer_id: dealerId,
      name,
      starts_on: startsOn,
      ends_on: endsOn,
      is_adjustment: isAdjustment,
      scheduled_open_on: scheduledOpenOn,
      scheduled_close_on: scheduledCloseOn
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({
    action: "create",
    entity: "accounting_period",
    entityId: data.id,
    meta: { is_adjustment: isAdjustment },
    dealerId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/periods");
  return { success: "Período contable creado" };
});

export const closeAccountingPeriodAction = withPermission("accounting.periods", async (formData: FormData, _dealerId: string) => {
  const periodId = String(formData.get("period_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!periodId) return { error: "Período no encontrado" };
  if (!reason) return { error: "Motivo de cierre requerido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("close_accounting_period", { p_period_id: periodId, p_reason: reason });
  if (error) return { error: error.message };

  revalidatePath("/accounting");
  revalidatePath("/accounting/periods");
  return { success: "Período cerrado" };
});

export const previewAccountingPeriodCloseAction = withPermission("accounting.periods", async (formData: FormData, dealerId: string, userId: string) => {
  if (!(await isActiveDealerActor(userId, dealerId))) {
    return { error: "Tu usuario no está activo en este concesionario." };
  }
  const periodId = String(formData.get("period_id") ?? "");
  if (!periodId) return { error: "Período no encontrado" };

  const { data, error } = await (await createSupabaseServerClient())
    .rpc("preview_accounting_period_close", { p_period_id: periodId });
  if (error) return { error: error.message };

  return {
    success: "Vista previa del cierre mensual calculada",
    preview: data as unknown as AccountingPeriodClosePreview
  };
});

export const reopenAccountingPeriodAction = withPermission("accounting.periods", async (formData: FormData, _dealerId: string) => {
  const periodId = String(formData.get("period_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!periodId) return { error: "Período no encontrado" };
  if (!reason) return { error: "Motivo de reapertura requerido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("reopen_accounting_period", { p_period_id: periodId, p_reason: reason });
  if (error) return { error: error.message };

  revalidatePath("/accounting");
  revalidatePath("/accounting/periods");
  return { success: "Período reabierto" };
});

export const generateFiscalYearPeriodsAction = withPermission("accounting.periods", async (formData: FormData, dealerId: string, userId: string) => {
  const fiscalYear = Number.parseInt(String(formData.get("fiscal_year") ?? ""), 10);
  const includeAdjustment = formData.get("include_adjustment") === "true" || formData.get("include_adjustment") === "on";
  if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 9999) {
    return { error: "Año fiscal inválido" };
  }

  const { data, error } = await createSupabaseAdminClient().rpc("generate_fiscal_year_periods", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_fiscal_year: fiscalYear,
    p_include_adjustment: includeAdjustment
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting");
  revalidatePath("/accounting/periods");
  return { success: data && data > 0 ? `Se generaron ${data} período(s) del año fiscal ${fiscalYear}.` : `Los períodos del año fiscal ${fiscalYear} ya existían.` };
});

export interface YearClosePreview {
  result_account_id?: string | null;
  fiscal_year: number;
  starts_on: string;
  ends_on: string;
  start_month: number;
  total_income: number;
  total_expense: number;
  net_income: number;
  draft_count: number;
  pending_outbox_count: number;
  open_periods_count: number;
  has_open_closing_period: boolean;
  existing_close_entry_id: string | null;
  can_close: boolean;
  blocking_reasons: string[];
  requirements?: AccountingCloseRequirement[];
  period_closures?: AccountingPeriodClosePreview[];
  lines?: Array<{
    account_id: string;
    code: string;
    name: string;
    debit: number;
    credit: number;
    memo: string;
  }> | null;
}

async function isActiveDealerActor(userId: string, dealerId: string): Promise<boolean> {
  const { data } = await createSupabaseAdminClient()
    .from("profiles")
    .select("dealer_id, is_active")
    .eq("id", userId)
    .maybeSingle();
  return data?.is_active === true && data.dealer_id === dealerId;
}

export const previewAccountingYearCloseAction = withPermission("accounting.year_close", async (formData: FormData, dealerId: string, userId: string) => {
  if (!(await isActiveDealerActor(userId, dealerId))) {
    return { error: "Tu usuario no está activo en este concesionario." };
  }
  const fiscalYear = Number.parseInt(String(formData.get("fiscal_year") ?? ""), 10);
  if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 9999) {
    return { error: "Año fiscal inválido" };
  }
  const closeOpenPeriods = formData.get("close_open_periods") === "true" || formData.get("close_open_periods") === "on";
  const expectedResultAccountRaw = String(formData.get("expected_result_account_id") ?? "").trim();
  const expectedResultAccountId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(expectedResultAccountRaw)
    ? expectedResultAccountRaw
    : null;

  const { data, error } = await createSupabaseAdminClient().rpc(
    "preview_accounting_year_close",
    closeOpenPeriods || expectedResultAccountId
      ? {
          p_dealer_id: dealerId,
          p_fiscal_year: fiscalYear,
          p_expected_result_account_id: expectedResultAccountId,
          p_close_open_periods: closeOpenPeriods
        }
      : {
          p_dealer_id: dealerId,
          p_fiscal_year: fiscalYear
        }
  );
  if (error) return { error: error.message };

  return { success: "Vista previa del cierre anual calculada", preview: data as unknown as YearClosePreview };
});

export const closeAccountingYearAction = withPermission("accounting.year_close", async (formData: FormData, dealerId: string, userId: string) => {
  if (!(await isActiveDealerActor(userId, dealerId))) {
    return { error: "Tu usuario no está activo en este concesionario." };
  }
  const fiscalYear = Number.parseInt(String(formData.get("fiscal_year") ?? ""), 10);
  const reason = String(formData.get("reason") ?? "").trim();
  const expectedResultAccountId = String(formData.get("expected_result_account_id") ?? "");
  const closeOpenPeriods = formData.get("close_open_periods") === "true" || formData.get("close_open_periods") === "on";
  if (!Number.isInteger(fiscalYear) || fiscalYear < 2000 || fiscalYear > 9999) {
    return { error: "Año fiscal inválido" };
  }
  if (!reason) return { error: "El motivo del cierre anual es obligatorio" };
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(expectedResultAccountId)) {
    return { error: "Genera una nueva vista previa antes de ejecutar el cierre anual." };
  }

  const { data, error } = await createSupabaseAdminClient().rpc("close_accounting_year", {
    p_dealer_id: dealerId,
    p_year: fiscalYear,
    p_expected_result_account_id: expectedResultAccountId,
    p_reason: reason,
    p_actor_id: userId,
    p_close_open_periods: closeOpenPeriods
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "create",
    entity: "accounting_year_close",
    entityId: data,
    meta: { fiscal_year: fiscalYear, close_open_periods: closeOpenPeriods },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/periods");
  revalidatePath("/accounting/journal");
  revalidatePath("/accounting/reports");
  return { success: `Cierre anual ${fiscalYear} ejecutado` };
});

export const createCostCenterAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  const budgetRaw = String(formData.get("budget") ?? "").trim();
  const currency = String(formData.get("currency") ?? "DOP");
  if (!name) return { error: "Nombre de centro de costo requerido" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  const budget = budgetRaw ? Number(budgetRaw) : null;
  if (budget !== null && (!Number.isFinite(budget) || budget < 0)) return { error: "Presupuesto inválido" };

  const { data, error } = await createSupabaseAdminClient()
    .from("cost_centers")
    .insert({ dealer_id: dealerId, name, budget, currency: currency as (typeof CURRENCIES)[number], is_active: true })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "cost_center", entityId: data.id, meta: { name }, dealerId, actorId: userId });
  revalidatePath("/accounting/periods");
  revalidatePath("/finance");
  return { success: "Centro de costo creado" };
});

export const toggleCostCenterAction = withPermission("accounting.catalog", async (formData: FormData, dealerId: string, userId: string) => {
  const id = String(formData.get("cost_center_id") ?? "").trim();
  const isActive = formData.get("is_active") === "true";
  if (!id) return { error: "Centro de costo no encontrado" };

  const { data, error } = await createSupabaseAdminClient()
    .from("cost_centers")
    .update({ is_active: isActive })
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Centro de costo no encontrado" };

  await logAudit({ action: "update", entity: "cost_center", entityId: id, meta: { is_active: isActive }, dealerId, actorId: userId });
  revalidatePath("/accounting/periods");
  revalidatePath("/finance");
  return { success: isActive ? "Centro de costo activado" : "Centro de costo desactivado" };
});

export const createJournalEntryAction = withPermission("accounting.journal", async (formData: FormData, dealerId: string) => {
  const entryDate = String(formData.get("entry_date") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const reasonValue = String(formData.get("reason") ?? "").trim();
  const reason = reasonValue === "none" ? "" : reasonValue;
  const documentNumber = String(formData.get("document_number") ?? "").trim();
  const currency = String(formData.get("currency") ?? "DOP");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0);

  if (!isIsoDate(entryDate)) return { error: "Fecha inválida" };
  if (!description) return { error: "Descripción requerida" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  const rate = currency === "USD" ? exchangeRate : 1;
  if (!Number.isFinite(rate) || rate <= 0) return { error: "Tasa de cambio requerida" };
  const rawLines = String(formData.get("lines") ?? "");
  let lines: { account_id: string; debit: number; credit: number; memo?: string }[];
  if (rawLines) {
    try {
      lines = JSON.parse(rawLines) as typeof lines;
    } catch {
      return { error: "Líneas del asiento inválidas" };
    }
  } else {
    const debitAccountId = String(formData.get("debit_account_id") ?? "");
    const creditAccountId = String(formData.get("credit_account_id") ?? "");
    const amount = Number(formData.get("amount") ?? 0);
    if (!debitAccountId || !creditAccountId) return { error: "Selecciona las cuentas del asiento" };
    if (debitAccountId === creditAccountId) return { error: "Las cuentas deben ser diferentes" };
    if (!Number.isFinite(amount) || amount <= 0) return { error: "Importe inválido" };
    lines = [{ account_id: debitAccountId, debit: amount, credit: 0 }, { account_id: creditAccountId, debit: 0, credit: amount }];
  }
  if (!Array.isArray(lines) || lines.length < 2 || lines.some((line) =>
    !line || typeof line.account_id !== "string" || !line.account_id ||
    !Number.isFinite(Number(line.debit)) || !Number.isFinite(Number(line.credit)) ||
    Number(line.debit) < 0 || Number(line.credit) < 0 ||
    (Number(line.debit) > 0) === (Number(line.credit) > 0)
  )) return { error: "Líneas del asiento inválidas" };
  const debitTotal = round2(lines.reduce((sum, line) => sum + Number(line.debit), 0));
  const creditTotal = round2(lines.reduce((sum, line) => sum + Number(line.credit), 0));
  if (debitTotal <= 0 || debitTotal !== creditTotal) return { error: "El asiento debe estar balanceado" };

  const supabase = await createSupabaseServerClient();
  const payload = {
    entry_date: entryDate,
    description,
    reason: reason || null,
    document_number: documentNumber || null,
    lines: lines.map((line) => ({
      ...line,
      currency,
      base_debit: round2(Number(line.debit) * rate),
      base_credit: round2(Number(line.credit) * rate),
      exchange_rate: currency === "USD" ? rate : null
    }))
  };
  const { data: entryId, error } = await supabase.rpc("create_journal_entry", { p_dealer_id: dealerId, p_entry: payload });
  if (error || !entryId) return { error: error?.message ?? "No se pudo crear el asiento" };

  await logAudit({ action: "create", entity: "journal_entry", entityId: entryId, meta: { entry_date: entryDate, currency, amount: debitTotal }, dealerId });
  revalidatePath("/accounting");
  revalidatePath("/accounting/journal");
  return { success: `Asiento creado en borrador${await duplicateDocumentNotice(supabase, dealerId, documentNumber, entryId)}` };
});

export const updateJournalEntryAction = withPermission("accounting.journal", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  const entryDate = String(formData.get("entry_date") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const reasonValue = String(formData.get("reason") ?? "").trim();
  const reason = reasonValue === "none" ? "" : reasonValue;
  const documentNumber = String(formData.get("document_number") ?? "").trim();
  const currency = String(formData.get("currency") ?? "DOP");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0);
  const rawLines = String(formData.get("lines") ?? "");
  if (!entryId) return { error: "Asiento no encontrado" };
  const supabase = await createSupabaseServerClient();
  const { data: entry } = await supabase.from("journal_entries").select("id").eq("id", entryId).eq("dealer_id", dealerId).maybeSingle();
  if (!entry) return { error: "Asiento no encontrado" };
  if (!isIsoDate(entryDate) || !description || !rawLines) return { error: "Datos de asiento inválidos" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  const rate = currency === "USD" ? exchangeRate : 1;
  if (!Number.isFinite(rate) || rate <= 0) return { error: "Tasa de cambio requerida" };
  let lines: { account_id: string; debit: number; credit: number; memo?: string }[];
  try {
    lines = JSON.parse(rawLines) as typeof lines;
  } catch {
    return { error: "Líneas del asiento inválidas" };
  }
  if (!Array.isArray(lines) || lines.length < 2 || lines.some((line) =>
    !line || typeof line.account_id !== "string" || !line.account_id ||
    !Number.isFinite(Number(line.debit)) || !Number.isFinite(Number(line.credit)) ||
    Number(line.debit) < 0 || Number(line.credit) < 0 ||
    (Number(line.debit) > 0) === (Number(line.credit) > 0)
  )) return { error: "Líneas del asiento inválidas" };
  const debitTotal = round2(lines.reduce((sum, line) => sum + Number(line.debit), 0));
  const creditTotal = round2(lines.reduce((sum, line) => sum + Number(line.credit), 0));
  if (debitTotal <= 0 || debitTotal !== creditTotal) return { error: "El asiento debe estar balanceado" };

  const { error } = await supabase.rpc("update_journal_entry_draft", {
    p_entry_id: entryId,
    p_entry: { entry_date: entryDate, description, reason, document_number: documentNumber },
    p_lines: lines.map((line) => ({
      ...line,
      debit: Number(line.debit),
      credit: Number(line.credit),
      currency,
      base_debit: round2(Number(line.debit) * rate),
      base_credit: round2(Number(line.credit) * rate),
      exchange_rate: currency === "USD" ? rate : null
    }))
  });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "journal_entry", entityId: entryId, meta: { entry_date: entryDate, currency, amount: debitTotal }, dealerId });
  revalidatePath("/accounting");
  revalidatePath("/accounting/journal");
  return { success: `Borrador actualizado${await duplicateDocumentNotice(supabase, dealerId, documentNumber, entryId)}` };
});

export const deleteJournalEntryAction = withPermission("accounting.journal", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  if (!entryId) return { error: "Asiento no encontrado" };
  const supabase = await createSupabaseServerClient();
  const { data: entry } = await supabase.from("journal_entries").select("id").eq("id", entryId).eq("dealer_id", dealerId).maybeSingle();
  if (!entry) return { error: "Asiento no encontrado" };
  const { error } = await supabase.rpc("delete_journal_entry_draft", { p_entry_id: entryId });
  if (error) return { error: error.message };
  await logAudit({ action: "delete", entity: "journal_entry", entityId: entryId, meta: { from: "draft" }, dealerId });
  revalidatePath("/accounting");
  return { success: "Borrador eliminado" };
});

export const createJournalReasonAction = withPermission("accounting.journal", async (formData: FormData, dealerId: string, userId: string) => {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return { error: "Motivo requerido" };
  const { data: created, error } = await createSupabaseAdminClient().from("journal_reasons").insert({ dealer_id: dealerId, name, created_by: userId }).select("id").single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "journal_reason", entityId: created?.id, meta: { name }, dealerId });
  revalidatePath("/accounting");
  return { success: "Motivo creado", reason: name };
});

export const cloneJournalEntryAction = withPermission("accounting.journal", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  if (!entryId) return { error: "Asiento no encontrado" };
  const supabase = await createSupabaseServerClient();
  const { data: entry } = await supabase.from("journal_entries")
    .select("id, entry_date, description, reason, document_number")
    .eq("id", entryId).eq("dealer_id", dealerId).maybeSingle();
  if (!entry) return { error: "Asiento no encontrado" };
  const { data: lines, error: linesError } = await supabase.from("journal_lines")
    .select("account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo")
    .eq("entry_id", entryId).eq("dealer_id", dealerId);
  if (linesError || !lines?.length) return { error: linesError?.message ?? "No se encontraron líneas" };
  const today = new Date().toISOString().slice(0, 10);
  const { data: cloneId, error } = await supabase.rpc("create_journal_entry", {
    p_dealer_id: dealerId,
    p_entry: {
      entry_date: today, description: `${entry.description} (copia)`, reason: entry.reason,
      document_number: entry.document_number,
      lines: lines.map((line) => ({
        account_id: line.account_id, debit: line.debit, credit: line.credit, currency: line.currency,
        base_debit: line.base_debit, base_credit: line.base_credit, exchange_rate: line.exchange_rate, memo: line.memo
      }))
    }
  });
  if (error || !cloneId) return { error: error?.message ?? "No se pudo clonar el asiento" };
  await logAudit({ action: "create", entity: "journal_entry", entityId: cloneId, meta: { cloned_from: entryId }, dealerId });
  revalidatePath("/accounting");
  return { success: "Asiento clonado en borrador" };
});

export const postJournalEntryAction = withPermission("accounting.post", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  if (!entryId) return { error: "Asiento no encontrado" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("post_journal_entry", { p_entry_id: entryId });
  if (error) return { error: error.message };

  await logAudit({ action: "update", entity: "journal_entry", entityId: entryId, meta: { to: "posted" }, dealerId });
  revalidatePath("/accounting");
  return { success: "Asiento contabilizado" };
});

export const saveAccountingPostingRuleAction = withPermission("accounting.posting_rules", async (formData: FormData, dealerId: string) => {
  const eventType = String(formData.get("event_type") ?? "").trim();
  const role = String(formData.get("role") ?? "").trim();
  const accountId = String(formData.get("account_id") ?? "").trim();
  if (!eventType || !role || !accountId) return { error: "Selecciona evento, rol y cuenta" };
  if (!rolesForEventType(eventType).includes(role as never)) {
    return { error: "El rol elegido no se usa en las reglas de ese evento. Elige uno de los roles que ofrece la lista." };
  }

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

export const retryAccountingEventAction = withPermission("accounting.event_recovery", async (formData: FormData, dealerId: string) => {
  const eventId = String(formData.get("event_id") ?? "");
  if (!eventId) return { error: "Evento no encontrado" };

  const supabase = await createSupabaseServerClient();
  const { data: event, error: eventError } = await supabase
    .from("accounting_event_outbox")
    .select("id")
    .eq("id", eventId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (eventError || !event) return { error: eventError?.message ?? "Evento no encontrado" };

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

export type RetryAccountingEventState = { success?: string; error?: string };

async function resolveAccountingDocumentPath(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  sourceType: string,
  sourceId: string
): Promise<string | null> {
  if (sourceType === "invoice_revenue" || sourceType === "invoice_cost") {
    const { data } = await supabase.from("invoices").select("id").eq("id", sourceId).eq("dealer_id", dealerId).maybeSingle();
    return data ? "/invoices/" + encodeURIComponent(data.id) : null;
  }
  if (sourceType === "payment_collection") {
    const { data: payment } = await supabase.from("payments").select("id, receivable_id")
      .eq("id", sourceId).eq("dealer_id", dealerId).maybeSingle();
    if (!payment?.receivable_id) return null;
    const { data: receivable } = await supabase.from("receivables").select("id")
      .eq("id", payment.receivable_id).eq("dealer_id", dealerId).maybeSingle();
    return receivable ? "/finance/receivables/" + encodeURIComponent(receivable.id) : null;
  }
  if (sourceType === "payment_supplier") {
    const { data: payment } = await supabase.from("payments").select("id, payable_id")
      .eq("id", sourceId).eq("dealer_id", dealerId).maybeSingle();
    if (!payment?.payable_id) return null;
    const { data: payable } = await supabase.from("payables").select("id")
      .eq("id", payment.payable_id).eq("dealer_id", dealerId).maybeSingle();
    return payable ? "/finance/payables/" + encodeURIComponent(payment.id) : null;
  }
  if (sourceType === "supplier_tax_document") {
    const { data } = await supabase.from("supplier_tax_documents").select("id")
      .eq("id", sourceId).eq("dealer_id", dealerId).maybeSingle();
    return data ? "/finance/expenses/" + encodeURIComponent(data.id) : null;
  }
  return null;
}

export const retryDocumentAccountingEventAction: (
  previousState: RetryAccountingEventState,
  formData: FormData
) => Promise<RetryAccountingEventState> = withPermission("accounting.event_recovery", async (formData: FormData, dealerId: string) => {
  const eventId = String(formData.get("event_id") ?? "").trim();
  const sourceType = String(formData.get("source_type") ?? "").trim();
  const sourceId = String(formData.get("source_id") ?? "").trim();
  if (!eventId || !sourceType || !sourceId) return { error: "Evento no encontrado para este origen." };

  try {
    const supabase = await createSupabaseServerClient();
    const { data: event, error: eventError } = await supabase
      .from("accounting_event_outbox")
      .select("id, event_type, status, source_type, source_id")
      .eq("id", eventId)
      .eq("dealer_id", dealerId)
      .eq("source_type", sourceType)
      .eq("source_id", sourceId)
      .maybeSingle();
    if (eventError || !event || event.status !== "failed" ||
      event.source_type !== sourceType || event.source_id !== sourceId) {
      return { error: "Evento no encontrado para este origen." };
    }

    const admin = createSupabaseAdminClient();
    try { await admin.rpc("process_accounting_event", { p_outbox_id: event.id }); } catch { /* Releer el outbox: el RPC pudo llegar al servidor aunque falle el transporte. */ }
    const { data: current, error: currentError } = await admin.from("accounting_event_outbox")
      .select("status, last_error, processed_entry_id")
      .eq("id", event.id)
      .eq("dealer_id", dealerId)
      .eq("source_type", sourceType)
      .eq("source_id", sourceId)
      .maybeSingle();
    const documentPath = await resolveAccountingDocumentPath(supabase, dealerId, event.source_type, event.source_id);
    if (documentPath) revalidatePath(documentPath);
    revalidatePath("/accounting");
    revalidatePath("/accounting/journal");
    revalidatePath("/accounting/event-reconciliation");

    if (currentError || !current) return { error: "No se pudo contabilizar el evento. Revisa la configuración contable y el período." };
    if (current.status === "failed") return { error: accountingFailureMessage(accountingFailureReason(current.last_error)) };
    if (current.status === "processed" && event.event_type === "source_reversal" && !current.processed_entry_id) {
      return { success: "Sin asiento que reversar" };
    }
    if (current.status !== "processed" || !current.processed_entry_id) {
      return { error: "No se pudo contabilizar el evento. Revisa la configuración contable y el período." };
    }

    await logAudit({
      action: "create",
      entity: "journal_entry",
      entityId: current.processed_entry_id,
      meta: { from_event: event.id, event_type: event.event_type },
      dealerId
    });
    return { success: "Evento contabilizado" };
  } catch {
    return { error: "No se pudo contabilizar el evento. Inténtalo de nuevo más tarde." };
  }
});

export const recoverFailedAccountingEventsAction = withPermission("accounting.event_recovery", async (_formData: FormData, dealerId: string, userId: string) => {
  let result: AccountingRecoveryResult;
  try {
    const response = await createSupabaseAdminClient().rpc("recover_failed_accounting_events", {
      p_dealer_id: dealerId,
      p_limit: 25
    });
    if (response.error || !isAccountingRecoveryResult(response.data)) {
      return { error: "No se pudo completar la recuperación. Inténtalo más tarde." };
    }
    result = response.data;
  } catch {
    return { error: "No se pudo completar la recuperación. Inténtalo más tarde." };
  }

  await logAudit({
    action: "update",
    entity: "accounting_event_recovery",
    meta: {
      failed_at_start: result.failed_at_start,
      attempted: result.attempted,
      recovered: result.recovered,
      still_failed: result.still_failed,
      not_attempted_limit: result.not_attempted_limit,
      skipped_concurrent: result.skipped_concurrent,
      batch_limit: result.batch_limit
    },
    dealerId,
    actorId: userId
  });
  revalidatePath("/accounting");
  revalidatePath("/accounting/event-reconciliation");

  const message = formatRecoveryResult(result);
  return result.recovered === 0 && result.attempted > 0
    ? { error: message, recovery: result }
    : { success: message, recovery: result };
});

export const reverseJournalEntryAction = withPermission("accounting.post", async (formData: FormData, dealerId: string) => {
  const entryId = String(formData.get("entry_id") ?? "");
  const reversalDate = String(formData.get("reversal_date") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!entryId) return { error: "Asiento no encontrado" };
  if (!isIsoDate(reversalDate)) return { error: "Fecha de reverso inválida" };
  if (!reason) return { error: "Motivo del reverso requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: source, error: sourceError } = await supabase
    .from("journal_entries")
    .select("source_type")
    .eq("id", entryId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (sourceError) return { error: sourceError.message };
  if (!source) return { error: "Asiento no encontrado" };
  if (isFinanceMovementSource(source.source_type)) {
    return { error: FINANCE_MOVEMENT_REVERSAL_MESSAGE };
  }
  if (isPettyCashSource(source.source_type)) {
    return { error: pettyCashReversalMessage(source.source_type) };
  }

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
