import type { createSupabaseServerClient } from "@autiva/database";
import { buildBalanceSheet, buildIncomeStatement, type AccountingAccountMeta } from "@/lib/accounting-reports";
import { trialBalance } from "@/lib/accounting-reconciliation";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;
type AccountingReportQueryLine = AccountingReportData["lines"][number] & {
  base_debit: number;
  base_credit: number;
};

export interface AccountingReportFilters {
  from?: string;
  to?: string;
  sourceType?: string;
  accountId?: string;
  structure?: string | null;
}

export interface AccountingReportData {
  accounts: AccountingAccountMeta[];
  entries: Array<{ id: string; entry_date: string; description: string; status: string; source_type: string | null }>;
  lines: Array<{
    entry_id: string;
    account_id: string;
    debit: number;
    credit: number;
    base_debit: number;
    base_credit: number;
    currency: string;
  }>;
  trial: ReturnType<typeof trialBalance>;
  income: ReturnType<typeof buildIncomeStatement>;
  balance: ReturnType<typeof buildBalanceSheet>;
}

/**
 * Cuentas contables que representan efectivo: las de las reglas `cash` y `bank`
 * más las que cada cuenta bancaria y cada caja tienen ligadas. Sin estas últimas,
 * el flujo de efectivo ignora los movimientos de cualquier banco o caja que no
 * use la cuenta de la regla.
 */
export async function fetchCashAccountIds(supabase: SupabaseClient, dealerId: string): Promise<Set<string>> {
  const [rules, banks, boxes, cashAccounts] = await Promise.all([
    supabase.from("accounting_posting_rules").select("account_id").eq("dealer_id", dealerId).in("role", ["cash", "bank"]),
    supabase.from("bank_accounts").select("accounting_account_id").eq("dealer_id", dealerId),
    supabase.from("cash_boxes").select("accounting_account_id").eq("dealer_id", dealerId),
    supabase.from("accounting_accounts").select("id").eq("dealer_id", dealerId).eq("cash_flow_category", "cash")
  ]);
  for (const result of [rules, banks, boxes, cashAccounts]) {
    if (result.error) throw new Error(`No se pudieron cargar las cuentas de efectivo: ${result.error.message}`);
  }
  const ids = new Set<string>();
  for (const row of rules.data ?? []) if (row.account_id) ids.add(row.account_id);
  for (const row of banks.data ?? []) if (row.accounting_account_id) ids.add(row.accounting_account_id);
  for (const row of boxes.data ?? []) if (row.accounting_account_id) ids.add(row.accounting_account_id);
  for (const row of cashAccounts.data ?? []) if (row.id) ids.add(row.id);
  return ids;
}

export async function fetchAccountingReportData(
  supabase: SupabaseClient,
  dealerId: string,
  filters: AccountingReportFilters
): Promise<AccountingReportData> {
  const { data: accounts, error: accountsError } = await supabase
    .from("accounting_accounts")
    .select("id, code, name, type, group_key, is_current, cash_flow_category")
    .eq("dealer_id", dealerId)
    .order("code");
  if (accountsError) throw new Error(`No se pudo cargar el catálogo contable: ${accountsError.message}`);

  const entries: AccountingReportData["entries"] = [];
  for (let offset = 0; ; offset += 1000) {
    let entryQuery = supabase
      .from("journal_entries")
      .select("id, entry_date, description, status, source_type")
      .eq("dealer_id", dealerId)
      .in("status", ["posted", "reversed"])
      .order("entry_date", { ascending: false })
      .order("id", { ascending: true });
    if (filters.from) entryQuery = entryQuery.gte("entry_date", filters.from);
    if (filters.to) entryQuery = entryQuery.lte("entry_date", filters.to);
    if (filters.sourceType) entryQuery = entryQuery.eq("source_type", filters.sourceType);
    const { data, error } = await entryQuery.range(offset, offset + 999);
    if (error) throw new Error(`No se pudieron cargar los asientos: ${error.message}`);
    const page = data ?? [];
    entries.push(...page);
    if (page.length < 1000) break;
  }

  const entryIds = entries.map((entry) => entry.id);
  const allLines: AccountingReportQueryLine[] = [];
  for (let start = 0; start < entryIds.length; start += 500) {
    const batchIds = entryIds.slice(start, start + 500);
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase
        .from("journal_lines")
        .select("id, entry_id, account_id, debit, credit, base_debit, base_credit, currency")
        .eq("dealer_id", dealerId)
        .in("entry_id", batchIds)
        .order("id", { ascending: true })
        .range(offset, offset + 999);
      if (error) throw new Error(`No se pudieron cargar las líneas contables: ${error.message}`);
      const page = data ?? [];
      allLines.push(...page);
      if (page.length < 1000) break;
    }
  }

  const accountList = (accounts ?? []) as AccountingAccountMeta[];
  const reportLines = allLines.map((line) => ({
    accountId: line.account_id,
    debit: String(line.base_debit),
    credit: String(line.base_credit)
  }));
  const trialLines = filters.accountId
    ? allLines.filter((line) => line.account_id === filters.accountId)
    : allLines;
  const reportTrialLines = trialLines.map((line) => ({
    accountId: line.account_id,
    debit: String(line.base_debit),
    credit: String(line.base_credit)
  }));
  const selectedLines = filters.accountId
    ? allLines.filter((line) => line.account_id === filters.accountId)
    : allLines;

  return {
    accounts: accountList,
    entries,
    lines: selectedLines.map(({ entry_id, account_id, debit, credit, base_debit, base_credit, currency }) => ({
      entry_id,
      account_id,
      debit,
      credit,
      base_debit,
      base_credit,
      currency
    })),
    trial: trialBalance(reportTrialLines),
    income: buildIncomeStatement(accountList, reportLines, { structure: filters.structure }),
    balance: buildBalanceSheet(accountList, reportLines)
  };
}
