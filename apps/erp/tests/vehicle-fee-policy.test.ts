import { describe, expect, it } from "vitest";
import { resolveVehicleFees } from "@/lib/vehicle-fee-policy";

describe("resolveVehicleFees", () => {
  it("suma solo cargos adicionales y normaliza las líneas a la moneda de salida", () => {
    const result = resolveVehicleFees({
      source: "import",
      currency: "DOP",
      exchangeRate: null,
      fees: [
        { concept: "placa", amount: "20000", currency: "DOP", mode: "additional" },
        { concept: "co2", amount: "6000", currency: "DOP", mode: "informational" },
        { concept: "marbete", amount: "3000", currency: "DOP", mode: "included" }
      ]
    });

    expect(result.additionalTotal).toBe("20000.00");
    expect(result.fees).toEqual([
      { concept: "placa", amount: "20000.00", currency: "DOP", mode: "additional" },
      { concept: "co2", amount: "6000.00", currency: "DOP", mode: "informational" },
      { concept: "marbete", amount: "3000.00", currency: "DOP", mode: "included" }
    ]);
  });

  it("no agrega cargos automáticamente cuando no hay selección expresa", () => {
    expect(resolveVehicleFees({
      source: "local",
      currency: "DOP",
      exchangeRate: null,
      fees: []
    })).toEqual({ additionalTotal: "0.00", fees: [] });
  });

  it("convierte DOP a USD y redondea el importe al centavo más cercano", () => {
    const result = resolveVehicleFees({
      source: "import",
      currency: "USD",
      exchangeRate: "60",
      fees: [{ concept: "placa", amount: "121.50", currency: "DOP", mode: "additional" }]
    });

    expect(result.additionalTotal).toBe("2.03");
    expect(result.fees[0]).toEqual({
      concept: "placa", amount: "2.03", currency: "USD", mode: "additional"
    });
  });

  it("convierte USD a DOP con tasa decimal exacta", () => {
    const result = resolveVehicleFees({
      source: "import",
      currency: "DOP",
      exchangeRate: "60.1234",
      fees: [{ concept: "co2", amount: "1.01", currency: "USD", mode: "additional" }]
    });

    expect(result.additionalTotal).toBe("60.72");
  });

  it("normaliza precisión decimal y conserva importes grandes sin perder centavos", () => {
    const result = resolveVehicleFees({
      source: "local",
      currency: "DOP",
      exchangeRate: null,
      fees: [
        { concept: "placa", amount: "1.005", currency: "DOP", mode: "additional" },
        { concept: "co2", amount: "999999999999999999999999.99", currency: "DOP", mode: "additional" }
      ]
    });

    expect(result.fees.map((fee) => fee.amount)).toEqual([
      "1.01",
      "999999999999999999999999.99"
    ]);
    expect(result.additionalTotal).toBe("1000000000000000000000001.00");
  });

  it("rechaza conceptos repetidos", () => {
    expect(() => resolveVehicleFees({
      source: "import",
      currency: "DOP",
      exchangeRate: null,
      fees: [
        { concept: "placa", amount: "1", currency: "DOP", mode: "included" },
        { concept: "placa", amount: "2", currency: "DOP", mode: "additional" }
      ]
    })).toThrow();
  });

  it.each(["-1", "NaN", "Infinity"]) ("rechaza el importe inválido %s", (amount) => {
    expect(() => resolveVehicleFees({
      source: "import",
      currency: "DOP",
      exchangeRate: null,
      fees: [{ concept: "placa", amount, currency: "DOP", mode: "additional" }]
    })).toThrow();
  });

  it.each([null, "0", "-60", "Infinity"]) ("rechaza la tasa %s al convertir monedas", (exchangeRate) => {
    expect(() => resolveVehicleFees({
      source: "import",
      currency: "USD",
      exchangeRate,
      fees: [{ concept: "placa", amount: "100", currency: "DOP", mode: "additional" }]
    })).toThrow();
  });

  it("cubre los fixtures F-06 de vehículo local sin cargos automáticos y con un cargo autorizado", () => {
    const localIncluded = resolveVehicleFees({
      source: "local",
      currency: "DOP",
      exchangeRate: null,
      fees: [
        { concept: "placa", amount: "20000", currency: "DOP", mode: "included" },
        { concept: "co2", amount: "6000", currency: "DOP", mode: "informational" },
        { concept: "marbete", amount: "3000", currency: "DOP", mode: "included" }
      ]
    });
    expect(localIncluded.additionalTotal).toBe("0.00");

    const localAuthorizedOnce = resolveVehicleFees({
      source: "local",
      currency: "DOP",
      exchangeRate: null,
      fees: [
        { concept: "placa", amount: "15000", currency: "DOP", mode: "additional" },
        { concept: "marbete", amount: "3000", currency: "DOP", mode: "included" }
      ]
    });
    expect(localAuthorizedOnce.additionalTotal).toBe("15000.00");
  });
});
