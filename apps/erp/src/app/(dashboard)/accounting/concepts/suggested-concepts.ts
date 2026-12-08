export interface SuggestedConceptSeed {
  name: string;
  scope: "banco" | "caja" | "gasto";
  direction: "entrada" | "salida";
}

/**
 * Conceptos iniciales recomendados por Trello #33 y #18 (nacen sin cuenta contable
 * hasta que Finanzas proponga la contrapartida y el contador designado la apruebe).
 */
export const SUGGESTED_TRANSACTION_CONCEPTS: readonly SuggestedConceptSeed[] = [
  { name: "Impuesto a las transferencias (0.15 %)", scope: "banco", direction: "salida" },
  { name: "Comisión bancaria", scope: "banco", direction: "salida" },
  { name: "Mantenimiento de cuenta", scope: "banco", direction: "salida" },
  { name: "Interés ganado", scope: "banco", direction: "entrada" },
  { name: "Devolución de cargo", scope: "banco", direction: "entrada" },
  { name: "Combustible", scope: "gasto", direction: "salida" },
  { name: "Alquiler", scope: "gasto", direction: "salida" },
  { name: "Electricidad", scope: "gasto", direction: "salida" },
  { name: "Agua", scope: "gasto", direction: "salida" },
  { name: "Teléfono e internet", scope: "gasto", direction: "salida" },
  { name: "Papelería", scope: "gasto", direction: "salida" },
  { name: "Mantenimiento y limpieza", scope: "gasto", direction: "salida" }
] as const;
