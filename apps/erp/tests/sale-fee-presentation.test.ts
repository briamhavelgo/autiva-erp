import { describe, expect, it } from "vitest";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";

describe("sale fee presentation", () => {
  it("suma solo los cargos adicionales y deja separados informativos e incluidos", () => {
    const groups = groupSaleOrderFees([
      { concept: "placa", amount: "102850.00", base_amount: "102850.00", currency: "DOP", mode: "additional" },
      { concept: "marbete", amount: "3000.00", base_amount: "3000.00", currency: "DOP", mode: "informational" },
      { concept: "co2", amount: "1500.00", base_amount: "1500.00", currency: "DOP", mode: "included" }
    ]);

    expect(groups.chargeable).toEqual([
      expect.objectContaining({ concept: "placa", amount: 102850 })
    ]);
    expect(groups.nonChargeable).toEqual([
      expect.objectContaining({ concept: "marbete", amount: 3000, modeLabel: "Informativo" }),
      expect.objectContaining({ concept: "co2", amount: 1500, modeLabel: "Incluido" })
    ]);
    expect(groups.chargeableTotal).toBe(102850);
  });

  it("separa cargos legacy pendientes sin sumarlos ni ocultarlos", () => {
    const groups = groupSaleOrderFees([
      { concept: "placa", amount: "20000.00", base_amount: "20000.00", currency: "DOP", mode: "legacy" },
      { concept: "marbete", amount: "3000.00", base_amount: "3000.00", currency: "DOP", mode: "additional" }
    ]);

    expect(groups.chargeableTotal).toBe(3000);
    expect(groups.legacyPending).toEqual([
      expect.objectContaining({ concept: "placa", amount: 20000, modeLabel: "Legacy pendiente" })
    ]);
    expect(groups.nonChargeable).toEqual([]);
  });

  it("no presenta importes no finitos o negativos como cargos cobrables", () => {
    expect(() => groupSaleOrderFees([
      { concept: "placa", amount: "not-a-number", base_amount: "0", currency: "DOP", mode: "additional" }
    ])).toThrow("Importe de cargo inválido");
    expect(() => groupSaleOrderFees([
      { concept: "placa", amount: "-1", base_amount: "0", currency: "DOP", mode: "additional" }
    ])).toThrow("Importe de cargo inválido");
  });
});
