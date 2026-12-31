import { createSupabaseServerClient } from "@autiva/database";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import type {
  BankReconciliationAccount,
  BankReconciliationStatementLine,
  BankReconciliationSummaryInput,
  BankReconciliationTransaction
} from "@/lib/bank-reconciliation-summary";

const MAX_ROWS = 100_000;

export async function loadBankReconciliationData({
  dealerId,
  bankAccountId,
  month
}: {
  dealerId: string;
  bankAccountId: string;
  month: string;
}): Promise<BankReconciliationSummaryInput> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Mes inválido");
  const monthStart = `${month}-01`;
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))
    .toISOString().slice(0, 10);
  const supabase = await createSupabaseServerClient();
  const [accountResult, rawTransactions, rawStatementLines, reconciliationResult] = await Promise.all([
    supabase.from("bank_accounts")
      .select("id, currency, opening_balance_cents")
      .eq("dealer_id", dealerId)
      .eq("id", bankAccountId)
      .maybeSingle(),
    readPaginatedRows((from, to) => supabase.from("transactions")
      .select("id, date, created_at, type, amount, record_status, note, counterparty, document_kind")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .lte("date", monthEnd)
      .order("date").order("created_at").order("id")
      .range(from, to), 1000, MAX_ROWS, { failOnIncomplete: true }),
    readPaginatedRows((from, to) => supabase.from("bank_statement_lines")
      .select("id, posted_on, line_no, balance_cents, status, matched_transaction_id, bank_statement_imports!bank_statement_lines_import_fkey(imported_at)")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .gte("posted_on", monthStart).lte("posted_on", monthEnd)
      .order("posted_on").order("line_no").order("id")
      .range(from, to), 1000, MAX_ROWS, { failOnIncomplete: true }),
    supabase.from("bank_reconciliations")
      .select("cutoff_date, statement_balance_cents")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .eq("period_month", month)
      .maybeSingle()
  ]);
  if (accountResult.error) throw new Error(accountResult.error.message);
  if (!accountResult.data) throw new Error("Cuenta bancaria no encontrada");
  if (reconciliationResult.error) throw new Error(reconciliationResult.error.message);

  const rawMatchedLines = await Promise.all(splitIntoChunks(rawTransactions.map(({ id }) => id), 500).map((ids) =>
    readPaginatedRows((from, to) => supabase.from("bank_statement_lines")
      .select("id, posted_on, line_no, balance_cents, status, matched_transaction_id, import_id, bank_statement_imports!bank_statement_lines_import_fkey(imported_at)")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .in("matched_transaction_id", ids)
      .eq("status", "matched")
      .order("id")
      .range(from, to), 1000, MAX_ROWS, { failOnIncomplete: true })
  ));
  const statementLines = new Map<string, BankReconciliationStatementLine>();
  for (const line of [...rawStatementLines, ...rawMatchedLines.flat()]) {
    statementLines.set(line.id, {
      id: line.id,
      postedOn: line.posted_on,
      lineNo: line.line_no,
      balanceCents: line.balance_cents,
      status: line.status,
      matchedTransactionId: line.matched_transaction_id,
      importedAt: line.bank_statement_imports?.imported_at ?? ""
    });
  }
  const rawBridgeMatches = await Promise.all(splitIntoChunks(rawTransactions.map(({ id }) => id), 500).map((ids) =>
    readPaginatedRows((from, to) => supabase.from("bank_statement_line_matches")
      .select("transaction_id, statement_line_id, id")
      .eq("dealer_id", dealerId)
      .in("transaction_id", ids)
      .order("transaction_id").order("id")
      .range(from, to), 1000, MAX_ROWS, { failOnIncomplete: true })
  ));
  // Some bridge lines predate this month or have no direct transaction link.
  // Read their posting dates without adding those lines to the balance input.
  const bridgeRows = rawBridgeMatches.flat();
  const bridgeLineIds = [...new Set(bridgeRows.map(({ statement_line_id }) => statement_line_id))];
  const bridgeLines = await Promise.all(splitIntoChunks(bridgeLineIds, 500).map((ids) =>
    readPaginatedRows((from, to) => supabase.from("bank_statement_lines")
      .select("id, posted_on")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .eq("status", "matched")
      .in("id", ids)
      .lte("posted_on", monthEnd)
      .order("id")
      .range(from, to), 1000, MAX_ROWS, { failOnIncomplete: true })
  ));
  const bridgePostingDates = new Map(bridgeLines.flat().map(({ id, posted_on }) => [id, posted_on]));
  const bridgeMatches = bridgeRows.flatMap(({ transaction_id, statement_line_id }) => {
    const postedOn = bridgePostingDates.get(statement_line_id);
    return postedOn ? [{ transactionId: transaction_id, postedOn }] : [];
  });

  const account: BankReconciliationAccount = {
    id: accountResult.data.id,
    currency: accountResult.data.currency,
    openingBalanceCents: accountResult.data.opening_balance_cents
  };
  const transactions: BankReconciliationTransaction[] = rawTransactions.map((row) => ({
    id: row.id,
    date: row.date,
    createdAt: row.created_at,
    type: row.type,
    amount: Number(row.amount),
    recordStatus: row.record_status,
    documentKind: row.document_kind,
    note: row.note,
    counterparty: row.counterparty
  }));
  return {
    month,
    account,
    transactions,
    statementLines: [...statementLines.values()],
    bridgeMatches,
    reconciliation: reconciliationResult.data
      ? {
          cutoffDate: reconciliationResult.data.cutoff_date,
          statementBalanceCents: reconciliationResult.data.statement_balance_cents
        }
      : null
  };
}
