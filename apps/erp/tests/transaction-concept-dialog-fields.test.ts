import { describe, expect, it } from "vitest";
import { compatibleTransactionConcepts, conceptFieldsForMovement, shouldPreselectConcept } from "../src/app/(dashboard)/finance/transaction-concepts";

describe("«Nuevo concepto» dentro del movimiento: ámbito y sentido", () => {
  it("un egreso crea un concepto de gasto y salida, sea cual sea la cuenta", () => {
    expect(conceptFieldsForMovement("bank", "expense")).toEqual({ scope: "gasto", direction: "salida" });
    expect(conceptFieldsForMovement("cash", "expense")).toEqual({ scope: "gasto", direction: "salida" });
  });

  it("un ingreso crea un concepto de entrada en el banco o la caja del movimiento", () => {
    expect(conceptFieldsForMovement("bank", "income")).toEqual({ scope: "banco", direction: "entrada" });
    expect(conceptFieldsForMovement("cash", "income")).toEqual({ scope: "caja", direction: "entrada" });
  });

  it("el concepto creado con esos valores es compatible con el movimiento que lo originó", () => {
    for (const [source, type] of [["bank", "expense"], ["cash", "expense"], ["bank", "income"], ["cash", "income"]] as const) {
      expect(shouldPreselectConcept({ id: "c1", name: "Comisión", account_id: null, ...conceptFieldsForMovement(source, type) }, source, type)).toBe(true);
    }
  });
});

describe("«Nuevo movimiento» sin tipo por defecto", () => {
  const concepts = [
    { id: "c1", name: "Comisión bancaria", account_id: null, scope: "banco", direction: "salida" },
    { id: "c2", name: "Interés ganado", account_id: null, scope: "banco", direction: "entrada" }
  ] as const;

  it("mientras no se elige ingreso o egreso, ningún concepto es compatible", () => {
    expect(compatibleTransactionConcepts([...concepts], "bank", "")).toEqual([]);
    expect(shouldPreselectConcept(concepts[0], "bank", "")).toBe(false);
  });

  it("al elegir el tipo aparecen solo los conceptos de ese sentido", () => {
    expect(compatibleTransactionConcepts([...concepts], "bank", "expense").map((concept) => concept.id)).toEqual(["c1"]);
    expect(compatibleTransactionConcepts([...concepts], "bank", "income").map((concept) => concept.id)).toEqual(["c2"]);
  });
});
