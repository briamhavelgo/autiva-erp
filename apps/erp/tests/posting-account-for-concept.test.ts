import { describe, expect, it } from "vitest";
import { postingAccountForConcept } from "../src/app/(dashboard)/finance/transaction-concepts";

describe("«Contabilizar»: cuenta propuesta desde el concepto", () => {
  const accounts = [{ id: "a-1" }, { id: "a-2" }];

  it("propone la cuenta del concepto cuando está entre las cuentas disponibles", () => {
    expect(postingAccountForConcept("a-2", accounts)).toBe("a-2");
  });

  it("no propone nada si el movimiento no tiene concepto o el concepto no tiene cuenta", () => {
    expect(postingAccountForConcept(null, accounts)).toBeNull();
    expect(postingAccountForConcept(undefined, accounts)).toBeNull();
    expect(postingAccountForConcept("", accounts)).toBeNull();
  });

  it("no propone una cuenta que ya no es seleccionable (inactiva o no imputable)", () => {
    expect(postingAccountForConcept("a-9", accounts)).toBeNull();
  });
});
