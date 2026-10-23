export type TransactionSourceKind = "bank" | "cash";

export interface TransactionSource {
  kind: TransactionSourceKind;
  id: string;
}

/** Formato de los selects: "bank:<uuid>" | "cash:<uuid>". */
export function parseTransactionSource(value: string): TransactionSource | null {
  const [kind, id, ...rest] = value.split(":");
  if (rest.length > 0 || !id) return null;
  if (kind !== "bank" && kind !== "cash") return null;
  return { kind, id };
}
