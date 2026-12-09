export type BankReconciliationClassification = "sin vínculo" | "conciliada" | "en conflicto";

export function classifyBankReconciliation(
  transactionIds: readonly string[],
  statementLines: readonly { matched_transaction_id: string | null; status: string }[],
  matchedTransactionIds?: ReadonlySet<string>
): Map<string, BankReconciliationClassification> {
  const matchesByTransactionId = new Map<string, number>();
  for (const line of statementLines) {
    if (line.status !== "matched" || line.matched_transaction_id === null) continue;
    const id = line.matched_transaction_id;
    matchesByTransactionId.set(id, (matchesByTransactionId.get(id) ?? 0) + 1);
  }

  return new Map(transactionIds.map((id) => {
    const matchCount = matchesByTransactionId.get(id) ?? 0;
    if (matchCount > 1) return [id, "en conflicto"];
    if (matchCount === 1 || matchedTransactionIds?.has(id)) return [id, "conciliada"];
    return [id, "sin vínculo"];
  }));
}

export function summarizeBankReconciliation(
  transactionIds: readonly string[],
  classifications: ReadonlyMap<string, BankReconciliationClassification>
): { reconciledCount: number; inTransit: number; conflictCount: number } {
  let reconciledCount = 0;
  let inTransit = 0;
  let conflictCount = 0;
  for (const id of transactionIds) {
    const classification = classifications.get(id);
    if (classification === "conciliada") reconciledCount += 1;
    else if (classification === "en conflicto") conflictCount += 1;
    else inTransit += 1;
  }
  return { reconciledCount, inTransit, conflictCount };
}
