import { describe, expect, it } from "vitest";
import { conceptDialogFieldsOnOpen, shouldPreselectConcept } from "../src/app/(dashboard)/finance/transaction-concepts";

describe("«Nuevo concepto» dentro del movimiento: valores al abrir", () => {
  // El diálogo se monta con el movimiento en su estado inicial (ingreso en banco: banco/entrada).
  const mounted = { scope: "banco", direction: "entrada" } as const;
  const forExpense = { scope: "gasto", direction: "salida" } as const;

  it("al abrirse toma el ámbito y el sentido del movimiento actual, no los del montaje", () => {
    expect(conceptDialogFieldsOnOpen(false, true, mounted, forExpense)).toEqual(forExpense);
  });

  it("mientras sigue abierto respeta lo que el usuario cambió", () => {
    const edited = { scope: "caja", direction: "salida" } as const;
    expect(conceptDialogFieldsOnOpen(true, true, edited, forExpense)).toEqual(edited);
  });

  it("al cerrarse conserva los valores (no hay nada que reiniciar hasta la próxima apertura)", () => {
    expect(conceptDialogFieldsOnOpen(true, false, forExpense, mounted)).toEqual(forExpense);
  });

  it("el concepto creado con los valores por defecto de un egreso en banco es compatible con ese egreso", async () => {
    const fields = conceptDialogFieldsOnOpen(false, true, mounted, forExpense);
    expect(shouldPreselectConcept({ id: "c1", name: "Comisión", account_id: null, ...fields }, "bank", "expense")).toBe(true);
  });
});
