import {
  classifyBankReconciliation,
  summarizeBankReconciliation,
  type BankReconciliationClassification
} from "@/lib/bank-reconciliation-classification";

export type BankReconciliationAccount = {
  id: string;
  currency: string;
  openingBalanceCents: number;
};

export type BankReconciliationTransaction = {
  id: string;
  date: string;
  createdAt: string;
  type: string;
  amount: number;
  recordStatus: string;
  documentKind?: string;
  note?: string | null;
  counterparty?: string | null;
};

export type BankReconciliationStatementLine = {
  id: string;
  postedOn: string;
  lineNo: number;
  importedAt?: string | null;
  balanceCents: number | null;
  status: string;
  matchedTransactionId: string | null;
};

export type BankReconciliationSummaryInput = {
  month: string;
  account: BankReconciliationAccount;
  transactions: BankReconciliationTransaction[];
  statementLines: BankReconciliationStatementLine[];
  bridgeMatches: { transactionId: string; postedOn: string }[];
  reconciliation: { cutoffDate: string; statementBalanceCents: number | null } | null;
};

export type BankReconciliationSummary = {
  month: string;
  cutoffDate: string;
  account: BankReconciliationAccount;
  openingBalanceCents: number;
  bookBalanceCents: number;
  statementBalanceCents: number | null;
  differenceCents: number | null;
  inTransitCents: number;
  priorInTransitCents: number;
  depositsInTransitCents: number;
  outstandingChecksCents: number;
  counts: ReturnType<typeof summarizeBankReconciliation>;
  classifications: Map<string, BankReconciliationClassification>;
  monthlyTransactions: BankReconciliationTransaction[];
  priorInTransit: BankReconciliationTransaction[];
};

function assertIsoDate(value: string): void {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new Error("Fecha inválida");
  }
}

function signedCents(transaction: BankReconciliationTransaction): number {
  const cents = Math.round(transaction.amount * 100);
  return transaction.type === "income" ? cents : -cents;
}

function compareTransactions(a: BankReconciliationTransaction, b: BankReconciliationTransaction): number {
  return a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

export function buildBankReconciliationSummary(
  input: BankReconciliationSummaryInput,
  cutoffDate: string
): BankReconciliationSummary {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.month)) throw new Error("Mes inválido");
  assertIsoDate(cutoffDate);
  if (cutoffDate.slice(0, 7) !== input.month) throw new Error("La fecha de corte debe pertenecer al mes");

  const monthStart = `${input.month}-01`;
  const activeTransactions = input.transactions.filter(({ recordStatus }) => recordStatus === "active");
  const openingBalanceCents = input.account.openingBalanceCents + activeTransactions
    .filter(({ date }) => date < monthStart)
    .reduce((total, transaction) => total + signedCents(transaction), 0);
  const monthlyTransactions = activeTransactions
    .filter(({ date }) => date >= monthStart && date <= cutoffDate)
    .sort(compareTransactions);
  const bookBalanceCents = openingBalanceCents + monthlyTransactions.reduce(
    (total, transaction) => total + signedCents(transaction),
    0
  );

  const classifications = classifyBankReconciliation(
    activeTransactions.map(({ id }) => id),
    input.statementLines
      .filter(({ postedOn }) => postedOn <= cutoffDate)
      .map(({ matchedTransactionId, status }) => ({
        matched_transaction_id: matchedTransactionId,
        status
      })),
    new Set(input.bridgeMatches
      .filter(({ postedOn }) => postedOn <= cutoffDate)
      .map(({ transactionId }) => transactionId))
  );
  const counts = summarizeBankReconciliation(
    monthlyTransactions.map(({ id }) => id),
    classifications
  );
  const priorInTransit = activeTransactions
    .filter(({ date, id }) => date < monthStart && classifications.get(id) === "sin vínculo")
    .sort(compareTransactions);
  const monthlyInTransit = monthlyTransactions.filter(({ id }) => classifications.get(id) === "sin vínculo");
  const inTransitCents = monthlyInTransit.reduce((total, transaction) => total + signedCents(transaction), 0);
  const priorInTransitCents = priorInTransit
    .reduce((total, transaction) => total + signedCents(transaction), 0);
  const pendingAtCutoff = [...priorInTransit, ...monthlyInTransit];
  const depositsInTransitCents = pendingAtCutoff.filter(({ type, documentKind }) =>
    type === "income" && (documentKind ?? "standard") === "standard")
    .reduce((total, transaction) => total + signedCents(transaction), 0);
  const outstandingChecksCents = pendingAtCutoff.filter(({ type, documentKind }) => type === "expense" && documentKind === "check")
    .reduce((total, transaction) => total - signedCents(transaction), 0);

  const exactSavedBalance = input.reconciliation?.cutoffDate === cutoffDate
    ? input.reconciliation.statementBalanceCents
    : null;
  const latestLineBalance = [...input.statementLines]
    .filter(({ postedOn, balanceCents, status }) =>
      postedOn >= monthStart && postedOn <= cutoffDate && balanceCents !== null
      && status !== "reversed"
    )
    .sort((a, b) =>
      b.postedOn.localeCompare(a.postedOn) || (b.importedAt ?? "").localeCompare(a.importedAt ?? "")
      || b.lineNo - a.lineNo || a.id.localeCompare(b.id)
    )[0]?.balanceCents ?? null;
  const statementBalanceCents = exactSavedBalance ?? latestLineBalance;

  return {
    month: input.month,
    cutoffDate,
    account: input.account,
    openingBalanceCents,
    bookBalanceCents,
    statementBalanceCents,
    differenceCents: statementBalanceCents === null ? null : statementBalanceCents - bookBalanceCents,
    inTransitCents,
    priorInTransitCents,
    depositsInTransitCents,
    outstandingChecksCents,
    counts,
    classifications,
    monthlyTransactions,
    priorInTransit
  };
}
