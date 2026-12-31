import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { suggestBankMatches, type SupportedCurrency } from "@/lib/bank-reconciliation";
import { hasExceededRowLimit } from "@/lib/bank-reconciliation-pagination";
import { classifyBankReconciliation } from "@/lib/bank-reconciliation-classification";
import { loadBankReconciliationData } from "@/lib/bank-reconciliation-data";
import { buildBankReconciliationSummary } from "@/lib/bank-reconciliation-summary";
import { BankReconciliationClient } from "./bank-reconciliation-client";

const PAGE_SIZE = 25;
const MAX_ROWS = 100_000;
type Params = Record<string, string | undefined>;

function monthRange(value: string | undefined): { month: string; from: string; to: string } {
  const month = value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
    ? value
    : new Date().toISOString().slice(0, 7);
  const from = `${month}-01`;
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return { month, from, to };
}

function pageHref(params: Params, page: number): string {
  const search = new URLSearchParams(
    Object.entries(params).filter((entry): entry is [string, string] => entry[1] !== undefined)
  );
  search.set("page", String(page));
  return `/accounting/bank-reconciliation?${search.toString()}`;
}

export default async function BankReconciliationPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const { month, from, to } = monthRange(params.month);
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  const dayTolerance = Math.min(30, Math.max(0, Number.parseInt(params.days ?? "3", 10) || 3));
  const matchByReference = params.ref === "1";
  const amountToleranceCents = Math.max(0, Math.round((Number(params.amount_tol ?? "0") || 0) * 100));
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();
  const canEdit = permissions.has("finance.bank_reconciliation");
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const [{ data: accounts }, { data: concepts }] = await Promise.all([
    supabase
      .from("bank_accounts")
      .select("id, name, currency, balance, opening_balance_cents")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("transaction_concepts")
      .select("id, name, scope, direction, account_id")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .in("scope", ["banco", "ambos"])
      .order("name")
  ]);
  const accountList = accounts ?? [];
  const selectedAccount = accountList.find((account) => account.id === params.bank_account_id) ?? accountList[0];
  const selectedAccountId = selectedAccount?.id ?? "";
  const candidateEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 3)).toISOString().slice(0, 10);
  const sharedDataPromise = selectedAccountId
    ? loadBankReconciliationData({ dealerId, bankAccountId: selectedAccountId, month })
    : Promise.resolve(null);

  const [{ data: imports }, { data: lines, count: lineCount }, { data: reconciliationRow }, transactions] =
    selectedAccountId
      ? await Promise.all([
          supabase.from("bank_statement_imports")
            .select("id, file_name, currency, status, total_lines, imported_at, file_sha256")
            .eq("dealer_id", dealerId).eq("bank_account_id", selectedAccountId)
            .order("imported_at", { ascending: false }).limit(20),
          supabase.from("bank_statement_lines")
            .select("id, import_id, posted_on, line_no, description, reference, debit_cents, credit_cents, balance_cents, currency, status, review_note", { count: "exact" })
            .eq("dealer_id", dealerId).eq("bank_account_id", selectedAccountId)
            .gte("posted_on", from).lte("posted_on", to)
            .order("posted_on", { ascending: false }).order("line_no", { ascending: false })
            .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1),
          supabase.from("bank_reconciliations")
            .select("status, cutoff_date, statement_balance_cents, reopen_reason, deposits_in_transit_cents, outstanding_checks_cents")
            .eq("dealer_id", dealerId).eq("bank_account_id", selectedAccountId).eq("period_month", month)
            .maybeSingle(),
          readPaginatedRows((offset, end) => supabase.from("transactions")
            .select("id, bank_account_id, type, amount, currency, date, created_at, note, counterparty, record_status")
            .eq("dealer_id", dealerId).eq("bank_account_id", selectedAccountId).lte("date", candidateEnd)
            .order("date").order("created_at").order("id").range(offset, end), 1000, MAX_ROWS)
        ])
      : [{ data: [] }, { data: [], count: 0 }, { data: null }, []];
  const sharedData = await sharedDataPromise;
  let summaryModel = null as ReturnType<typeof buildBankReconciliationSummary> | null;
  let invalidCutoffDate = false;
  if (sharedData) {
    try {
      summaryModel = buildBankReconciliationSummary(sharedData, params.cutoff_date ?? to);
    } catch {
      invalidCutoffDate = true;
      summaryModel = buildBankReconciliationSummary(sharedData, to);
    }
  }
  const cutoffDate = summaryModel?.cutoffDate ?? to;
  const savedCutoff = reconciliationRow?.status === "closed" && reconciliationRow.cutoff_date === cutoffDate
    ? reconciliationRow : null;

  if (hasExceededRowLimit([transactions.length], MAX_ROWS)) {
    return (
      <div className="space-y-6">
        <PageHeader title="Conciliación bancaria" description="Importación idempotente de extractos CSV y conciliación asistida por cuenta bancaria" />
        <p role="alert" className="text-destructive">
          No se puede calcular el resumen: se alcanzó el límite de 100,000 filas y los datos podrían estar incompletos.
        </p>
      </div>
    );
  }

  const matchedLines: {
    id: string;
    matched_transaction_id: string | null;
    status: string;
    posted_on: string;
    reference: string | null;
    import_id: string;
  }[] = [];
  const transactionIdBatches = splitIntoChunks(transactions.map(({ id }) => id), 500);
  const bridgeMatchedIds = new Set<string>();
  for (const ids of transactionIdBatches) {
    const remainingRows = MAX_ROWS - matchedLines.length;
    const [rows, { data: bridgeRows }] = await Promise.all([
      readPaginatedRows((offset, end) => supabase.from("bank_statement_lines")
        .select("id, matched_transaction_id, status, posted_on, reference, import_id")
        .eq("dealer_id", dealerId).in("matched_transaction_id", ids).eq("status", "matched")
        .order("id").range(offset, end), 1000, Math.max(1, remainingRows)),
      supabase.from("bank_statement_line_matches")
        .select("transaction_id")
        .eq("dealer_id", dealerId)
        .in("transaction_id", ids)
    ]);
    matchedLines.push(...rows);
    for (const b of bridgeRows ?? []) bridgeMatchedIds.add(b.transaction_id);
    if (hasExceededRowLimit([matchedLines.length], MAX_ROWS)) break;
  }
  if (hasExceededRowLimit([matchedLines.length], MAX_ROWS)) {
    return (
      <div className="space-y-6">
        <PageHeader title="Conciliación bancaria" description="Importación idempotente de extractos CSV y conciliación asistida por cuenta bancaria" />
        <p role="alert" className="text-destructive">
          No se puede calcular el resumen: se alcanzó el límite de 100,000 filas y los datos podrían estar incompletos.
        </p>
      </div>
    );
  }

  const classifications = classifyBankReconciliation(transactions.map(({ id }) => id), matchedLines, bridgeMatchedIds);
  const matchedTransactionIds = new Set([
    ...matchedLines.map(({ matched_transaction_id }) => matched_transaction_id).filter(Boolean) as string[],
    ...bridgeMatchedIds
  ]);
  const activeTransactions = transactions.filter((tx) => tx.record_status === "active");
  const monthlyConflictTransactions = activeTransactions.filter((tx) => tx.date >= from && tx.date <= to);
  const summaryCounts = summaryModel?.counts ?? { reconciledCount: 0, inTransit: 0, conflictCount: 0 };
  const linesByTransactionId = new Map<string, typeof matchedLines>();
  for (const line of matchedLines) {
    if (!line.matched_transaction_id) continue;
    const group = linesByTransactionId.get(line.matched_transaction_id) ?? [];
    group.push(line);
    linesByTransactionId.set(line.matched_transaction_id, group);
  }
  const conflictGroups = monthlyConflictTransactions
    .filter(({ id }) => classifications.get(id) === "en conflicto")
    .map((tx) => ({
      transactionId: tx.id,
      transactionLabel: tx.note ?? tx.counterparty ?? "Transacción",
      lines: (linesByTransactionId.get(tx.id) ?? []).map((line) => ({
          id: line.id,
          postedOn: line.posted_on,
          reference: line.reference,
          importId: line.import_id
        }))
    }));
  const candidates = transactions.filter((tx) =>
    tx.record_status === "active"
    && !matchedTransactionIds.has(tx.id)
    && tx.date >= new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1) - 3 * 86_400_000).toISOString().slice(0, 10)
  );
  const suggestions = suggestBankMatches({
    dealerId,
    bankAccountId: selectedAccountId,
    lines: (lines ?? []).map((line) => ({
      id: line.id, postedOn: line.posted_on, description: line.description, reference: line.reference,
      debitCents: line.debit_cents, creditCents: line.credit_cents,
      currency: line.currency as SupportedCurrency, status: line.status
    })),
    transactions: candidates.map((tx) => ({
      id: tx.id, dealerId, bankAccountId: tx.bank_account_id,
      type: tx.type === "income" ? "income" : "expense",
      amountCents: Math.round(Number(tx.amount) * 100), currency: tx.currency as SupportedCurrency,
      date: tx.date, note: tx.note, counterparty: tx.counterparty,
      recordStatus: tx.record_status, reconciled: matchedTransactionIds.has(tx.id)
    })),
    criteria: { dayTolerance, matchByReference, amountToleranceCents }
  });
  const suggestionsByLineId = new Map(suggestions.map((suggestion) => [suggestion.lineId, suggestion]));
  const totalPages = Math.max(1, Math.ceil((lineCount ?? 0) / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <PageHeader title="Conciliación bancaria" description="Importación idempotente de extractos CSV y conciliación asistida por cuenta bancaria" />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros y flujo de efectivo</Link></Button>
      </div>
      {invalidCutoffDate && (
        <p role="status" className="text-muted-foreground">
          Fecha de corte inválida; se normalizó al fin del mes: {cutoffDate}.
        </p>
      )}
      <BankReconciliationClient
        accounts={accountList.map(({ id, name, currency }) => ({ id, name, currency }))}
        selectedAccountId={selectedAccountId}
        month={month}
        exportFrom={from}
        exportTo={to}
        cutoffDate={cutoffDate}
        differenceCents={summaryModel?.differenceCents ?? null}
        priorInTransit={(summaryModel?.priorInTransit ?? []).map(({ id, date, type, amount, note, counterparty }) => ({ id, date, type, amount, note, counterparty }))}
        summary={{
          openingBalanceCents: summaryModel?.openingBalanceCents ?? 0,
          closingBookBalance: (summaryModel?.bookBalanceCents ?? 0) / 100,
          currentBookBalance: Number(selectedAccount?.balance ?? 0),
          statementBalance: summaryModel?.statementBalanceCents == null ? null : summaryModel.statementBalanceCents / 100,
          inTransit: summaryCounts.inTransit,
          inTransitCents: summaryModel?.inTransitCents ?? 0,
          priorInTransitCents: summaryModel?.priorInTransitCents ?? 0,
          depositsInTransitCents: savedCutoff?.deposits_in_transit_cents ?? summaryModel?.depositsInTransitCents ?? 0,
          outstandingChecksCents: savedCutoff?.outstanding_checks_cents ?? summaryModel?.outstandingChecksCents ?? 0,
          reconciledCount: summaryCounts.reconciledCount,
          conflictCount: summaryCounts.conflictCount,
          currency: selectedAccount?.currency ?? "DOP"
        }}
        canEdit={canEdit}
        reconciliation={{
          status: reconciliationRow?.status === "closed" ? "closed" : "open",
          cutoffDate: reconciliationRow?.cutoff_date ?? to,
          statementBalanceCents: reconciliationRow?.statement_balance_cents ?? null,
          reopenReason: reconciliationRow?.reopen_reason ?? null
        }}
        criteria={{ dayTolerance, matchByReference, amountToleranceCents }}
        unmatchedTransactions={candidates.map((tx) => ({
          id: tx.id,
          date: tx.date,
          type: tx.type,
          amountCents: Math.round(Number(tx.amount) * 100),
          note: tx.note,
          counterparty: tx.counterparty
        }))}
        page={page}
        totalPages={totalPages}
        totalLines={lineCount ?? 0}
        previousHref={page > 1 ? pageHref({ ...params, month }, page - 1) : undefined}
        nextHref={page < totalPages ? pageHref({ ...params, month }, page + 1) : undefined}
        imports={(imports ?? []).map((imp) => ({
          id: imp.id, fileName: imp.file_name, currency: imp.currency, status: imp.status,
          totalLines: imp.total_lines, importedAt: imp.imported_at, fileSha256: imp.file_sha256
        }))}
        lines={(lines ?? []).map((line) => {
          const suggestion = suggestionsByLineId.get(line.id);
          return {
            id: line.id, postedOn: line.posted_on, description: line.description, reference: line.reference,
            debitCents: line.debit_cents, creditCents: line.credit_cents, currency: line.currency,
            status: line.status, reviewNote: line.review_note, suggestionStatus: suggestion?.status ?? "none",
            candidates: (suggestion?.candidates ?? []).map((candidate) => ({
              id: candidate.id, date: candidate.date, note: candidate.note, amountCents: candidate.amountCents
            }))
          };
        })}
        conflictGroups={conflictGroups}
        concepts={(concepts ?? []).map((concept) => ({
          id: concept.id,
          name: concept.name,
          direction: concept.direction,
          hasAccount: Boolean(concept.account_id)
        }))}
      />
    </div>
  );
}
