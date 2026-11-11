import type { createSupabaseServerClient } from "@autiva/database";
import { buildBalanceSheet, buildIncomeStatement, type AccountingAccountMeta } from "@/lib/accounting-reports";
import { trialBalance } from "@/lib/accounting-reconciliation";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface AccountingReportFilters {
  from?: string;
  to?: string;
  sourceType?: string;
  accountId?: string;
}

export interface AccountingReportData {
  accounts: AccountingAccountMeta[];
  entries: Array<{ id: string; entry_date: string; description: string; status: string; source_type: string | null }>;
  lines: Array<{ entry_id: string; account_id: string; debit: number; credit: number; currency: string }>;
  trial: ReturnType<typeof trialBalance>;
  income: ReturnType<typeof buildIncomeStatement>;
  balance: ReturnType<typeof buildBalanceSheet>;
}

export async function fetchAccountingReportData(
  supabase: SupabaseClient,
  dealerId: string,
  filters: AccountingReportFilters
): Promise<AccountingReportData> {
  const { data: accounts } = await supabase
    .from("accounting_accounts")
    .select("id, code, name, type")
    .eq("dealer_id", dealerId)
    .order("code");

  let entryQuery = supabase
    .from("journal_entries")
    .select("id, entry_date, description, status, source_type")
    .eq("dealer_id", dealerId)
    .in("status", ["posted", "reversed"])
    .order("entry_date", { ascending: false })
    .limit(2000);
  if (filters.from) entryQuery = entryQuery.gte("entry_date", filters.from);
  if (filters.to) entryQuery = entryQuery.lte("entry_date", filters.to);
  if (filters.sourceType) entryQuery = entryQuery.eq("source_type", filters.sourceType);
  const { data: entries } = await entryQuery;

  const entryIds = (entries ?? []).map((entry) => entry.id);
  let lineQuery = supabase
    .from("journal_lines")
    .select("entry_id, account_id, debit, credit, currency")
    .eq("dealer_id", dealerId)
    .in("entry_id", entryIds.length ? entryIds : ["00000000-0000-0000-0000-000000000000"]);
  if (filters.accountId) lineQuery = lineQuery.eq("account_id", filters.accountId);
  const { data: lines } = await lineQuery;

  const accountList = (accounts ?? []) as AccountingAccountMeta[];
  const reportLines = (lines ?? []).map((line) => ({
    accountId: line.account_id,
    debit: String(line.debit),
    credit: String(line.credit)
  }));

  return {
    accounts: accountList,
    entries: entries ?? [],
    lines: lines ?? [],
    trial: trialBalance(reportLines),
    income: buildIncomeStatement(accountList, reportLines),
    balance: buildBalanceSheet(accountList, reportLines)
  };
}
