export interface TransactionConceptOption {
  id: string;
  name: string;
  scope: "banco" | "caja" | "gasto";
  direction: "entrada" | "salida";
  account_id: string | null;
}

export function compatibleTransactionConcepts(
  concepts: TransactionConceptOption[],
  source: "bank" | "cash" | "",
  type: "income" | "expense"
) {
  const scope = source === "bank" ? "banco" : source === "cash" ? "caja" : null;
  const direction = type === "income" ? "entrada" : "salida";
  return concepts.filter((concept) =>
    concept.direction === direction &&
    (concept.scope === scope || (type === "expense" && concept.scope === "gasto"))
  );
}

export function shouldPreselectConcept(
  concept: TransactionConceptOption,
  source: "bank" | "cash" | "",
  type: "income" | "expense"
) {
  return compatibleTransactionConcepts([concept], source, type).length > 0;
}
