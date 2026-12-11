export interface TransactionConceptOption {
  id: string;
  name: string;
  scope: "banco" | "caja" | "gasto";
  direction: "entrada" | "salida";
  account_id: string | null;
}

export interface ConceptDialogFields {
  scope: TransactionConceptOption["scope"];
  direction: TransactionConceptOption["direction"];
}

/**
 * Ámbito y sentido del concepto que se crea desde un movimiento: salen del propio movimiento (un egreso es un
 * «gasto» de salida; un ingreso es de entrada en el banco o la caja elegidos) y no se editan en el diálogo.
 */
export function conceptFieldsForMovement(source: "bank" | "cash" | "", type: "income" | "expense" | ""): ConceptDialogFields {
  return {
    scope: type === "expense" ? "gasto" : source === "cash" ? "caja" : "banco",
    direction: type === "income" ? "entrada" : "salida"
  };
}

export function compatibleTransactionConcepts(
  concepts: TransactionConceptOption[],
  source: "bank" | "cash" | "",
  type: "income" | "expense" | ""
) {
  // Sin tipo elegido todavía no hay sentido con el que comparar: ningún concepto es compatible.
  if (!type) return [];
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
  type: "income" | "expense" | ""
) {
  return compatibleTransactionConcepts([concept], source, type).length > 0;
}
