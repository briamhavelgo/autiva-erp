import { describe, expect, it } from "vitest";
import { normalizeCostTypeCode } from "@/app/(dashboard)/accounting/vehicle-cost-types/cost-type-code";

describe("normalizeCostTypeCode", () => {
  it("normalizes accents, spaces, and punctuation to snake_case", () => {
    expect(normalizeCostTypeCode("Gestoría / Placa")).toBe("gestoria_placa");
    expect(normalizeCostTypeCode("  Impuesto   adicional  ")).toBe("impuesto_adicional");
  });

  it("falls back to custom_cost when input has no alphanumeric characters", () => {
    expect(normalizeCostTypeCode("---")).toBe("custom_cost");
  });
});
