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
 * Ámbito y sentido con que abre «Nuevo concepto» dentro del movimiento: al abrirse vuelven a los valores del movimiento
 * actual (los del montaje pueden ser de otro tipo o cuenta); mientras sigue abierto se respeta lo que el usuario cambió.
 */
export function conceptDialogFieldsOnOpen(
  wasOpen: boolean,
  isOpen: boolean,
  current: ConceptDialogFields,
  defaults: ConceptDialogFields
): ConceptDialogFields {
  return isOpen && !wasOpen ? defaults : current;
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
