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

/**
 * Cuenta contable que «Contabilizar» propone para un movimiento guardado con concepto sin asiento:
 * la del concepto, siempre que siga entre las cuentas imputables activas del selector.
 */
export function postingAccountForConcept(
  conceptAccountId: string | null | undefined,
  accounts: { id: string }[]
): string | null {
  return conceptAccountId && accounts.some((account) => account.id === conceptAccountId) ? conceptAccountId : null;
}
