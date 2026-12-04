import { describe, expect, it } from "vitest";
import { MANUAL_B17_ERROR, manualSupplierDocumentNcfError } from "../src/lib/manual-supplier-document";

describe("registro manual de comprobantes del 606", () => {
  it("rechaza un B17 escrito a mano, sin importar mayúsculas ni espacios", () => {
    expect(manualSupplierDocumentNcfError("B1700000001")).toBe(MANUAL_B17_ERROR);
    expect(manualSupplierDocumentNcfError(" b1700000001 ")).toBe(MANUAL_B17_ERROR);
  });

  it("acepta los demás comprobantes", () => {
    expect(manualSupplierDocumentNcfError("B0100000001")).toBeNull();
    expect(manualSupplierDocumentNcfError("B1100000001")).toBeNull();
    expect(manualSupplierDocumentNcfError("E310000000001")).toBeNull();
  });
});
