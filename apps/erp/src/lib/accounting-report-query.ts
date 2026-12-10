import type { createSupabaseServerClient } from "@autiva/database";
import {
  buildAccountingCashFlowStatement,
  buildBalanceSheet,
  buildEquityChangesStatement,
  buildIncomeStatement,
  type AccountingAccountMeta,
  type EquityChangesStatement
} from "@/lib/accounting-reports";
import { trialBalance } from "@/lib/accounting-reconciliation";
import type { CashFlowStatement } from "@/lib/bank-reconciliation";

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
  compareFrom?: string;
  compareTo?: string;
  cashAccountIds?: Set<string>;
}

export interface AccountingDealerHeader {
  name: string;
  rnc: string | null;
  currency: string;
}

export interface AccountingReportComparison {
  periodLabel: string;
  from?: string;
  to?: string;
  trial: ReturnType<typeof trialBalance>;
  income: ReturnType<typeof buildIncomeStatement>;
  balance: ReturnType<typeof buildBalanceSheet>;
  equityChanges: EquityChangesStatement;
  cashFlow?: CashFlowStatement;
}

export interface AccountingReportData {
  accounts: AccountingAccountMeta[];
  dealerHeader?: AccountingDealerHeader;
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
  equityChanges?: EquityChangesStatement;
  comparison?: AccountingReportComparison;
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

async function fetchEntriesAndLines(
  supabase: SupabaseClient,
  dealerId: string,
  range: { from?: string; to?: string; ltTo?: string; sourceType?: string }
): Promise<{ entries: AccountingReportData["entries"]; lines: AccountingReportQueryLine[] }> {
  const entries: AccountingReportData["entries"] = [];
  for (let offset = 0; ; offset += 1000) {
    let entryQuery = supabase
      .from("journal_entries")
      .select("id, entry_date, description, status, source_type")
      .eq("dealer_id", dealerId)
      .in("status", ["posted", "reversed"])
      .order("entry_date", { ascending: false })
      .order("id", { ascending: true });
    if (range.from) entryQuery = entryQuery.gte("entry_date", range.from);
    if (range.to) entryQuery = entryQuery.lte("entry_date", range.to);
    if (range.ltTo) entryQuery = entryQuery.lt("entry_date", range.ltTo);
    if (range.sourceType) entryQuery = entryQuery.eq("source_type", range.sourceType);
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
  return { entries, lines: allLines };
}

function toReportLines(lines: AccountingReportQueryLine[]) {
  return lines.map((line) => ({
    accountId: line.account_id,
    debit: String(line.base_debit),
    credit: String(line.base_credit)
  }));
}

export async function fetchAccountingReportData(
  supabase: SupabaseClient,
  dealerId: string,
  filters: AccountingReportFilters
): Promise<AccountingReportData> {
  const dealerQuery = supabase
    .from("dealers")
    .select("name, legal_name, rnc, issuer_document")
    .eq("id", dealerId);
  const profileQuery = supabase
    .from("dealer_accounting_profiles")
    .select("base_currency")
    .eq("dealer_id", dealerId)
    .eq("status", "active");
  const [{ data: accounts, error: accountsError }, dealerRes, profileRes] = await Promise.all([
    supabase
      .from("accounting_accounts")
      .select("id, code, name, type, group_key, is_current, cash_flow_category")
      .eq("dealer_id", dealerId)
      .order("code"),
    typeof (dealerQuery as { maybeSingle?: unknown }).maybeSingle === "function"
      ? dealerQuery.maybeSingle()
      : Promise.resolve({ data: null }),
    typeof (profileQuery as { maybeSingle?: unknown }).maybeSingle === "function"
      ? profileQuery.maybeSingle()
      : Promise.resolve({ data: null })
  ]);
  const dealerRow = dealerRes.data;
  const profileRow = profileRes.data;
  if (accountsError) throw new Error(`No se pudo cargar el catálogo contable: ${accountsError.message}`);

  const accountList = (accounts ?? []) as AccountingAccountMeta[];
  const dealerHeader: AccountingDealerHeader = {
    name: dealerRow?.legal_name || dealerRow?.name || "Concesionario",
    rnc: dealerRow?.issuer_document || dealerRow?.rnc || null,
    currency: profileRow?.base_currency ?? "DOP"
  };

  const [{ entries, lines: allLines }, priorData] = await Promise.all([
    fetchEntriesAndLines(supabase, dealerId, {
      from: filters.from,
      to: filters.to,
      sourceType: filters.sourceType
    }),
    filters.from && !filters.sourceType
      ? fetchEntriesAndLines(supabase, dealerId, { ltTo: filters.from })
      : Promise.resolve({ entries: [], lines: [] as AccountingReportQueryLine[] })
  ]);

  const reportLines = toReportLines(allLines);
  const priorReportLines = toReportLines(priorData.lines);
  // El Balance General acumula saldos históricos desde el inicio hasta la fecha de corte (`to`).
  const cumulativeBalanceLines = filters.from && !filters.sourceType
    ? [...priorReportLines, ...reportLines]
    : reportLines;

  const trialLines = filters.accountId
    ? allLines.filter((line) => line.account_id === filters.accountId)
    : allLines;
  const selectedLines = filters.accountId
    ? allLines.filter((line) => line.account_id === filters.accountId)
    : allLines;

  let comparison: AccountingReportComparison | undefined;
  if (filters.compareFrom || filters.compareTo) {
    const [compPeriod, compPrior] = await Promise.all([
      fetchEntriesAndLines(supabase, dealerId, {
        from: filters.compareFrom,
        to: filters.compareTo,
        sourceType: filters.sourceType
      }),
      filters.compareFrom && !filters.sourceType
        ? fetchEntriesAndLines(supabase, dealerId, { ltTo: filters.compareFrom })
        : Promise.resolve({ entries: [], lines: [] as AccountingReportQueryLine[] })
    ]);
    const compReportLines = toReportLines(compPeriod.lines);
    const compPriorLines = toReportLines(compPrior.lines);
    const compCumulativeLines = filters.compareFrom && !filters.sourceType
      ? [...compPriorLines, ...compReportLines]
      : compReportLines;
    const compTrialLines = filters.accountId
      ? compPeriod.lines.filter((line) => line.account_id === filters.accountId)
      : compPeriod.lines;
    const compSelectedLines = filters.accountId
      ? compPeriod.lines.filter((line) => line.account_id === filters.accountId)
      : compPeriod.lines;
    comparison = {
      periodLabel: `${filters.compareFrom || "Inicio"} – ${filters.compareTo || "Actualidad"}`,
      from: filters.compareFrom,
      to: filters.compareTo,
      trial: trialBalance(toReportLines(compTrialLines)),
      income: buildIncomeStatement(accountList, compReportLines, { structure: filters.structure }),
      balance: buildBalanceSheet(accountList, compCumulativeLines),
      equityChanges: buildEquityChangesStatement(accountList, compReportLines, compPriorLines),
      cashFlow: filters.cashAccountIds
        ? buildAccountingCashFlowStatement(compSelectedLines, compPeriod.entries, filters.cashAccountIds, accountList)
        : undefined
    };
  }

  return {
    accounts: accountList,
    dealerHeader,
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
    trial: trialBalance(toReportLines(trialLines)),
    income: buildIncomeStatement(accountList, reportLines, { structure: filters.structure }),
    balance: buildBalanceSheet(accountList, cumulativeBalanceLines),
    equityChanges: buildEquityChangesStatement(accountList, reportLines, priorReportLines),
    comparison
  };
}
