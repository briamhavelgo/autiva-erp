import { describe, expect, it } from "vitest";
import { saleTotalDop } from "@/lib/sale-amounts";

describe("saleTotalDop", () => {
  it("usa el total de la orden en pesos", () => {
    expect(saleTotalDop({ total: 480000, sale_currency: "DOP", exchange_rate: null })).toBe(480000);
  });

  it("convierte órdenes en USD con la tasa guardada en la orden", () => {
    expect(saleTotalDop({ total: 10000, sale_currency: "USD", exchange_rate: 60.5 })).toBe(605000);
  });

  it("una orden USD sin tasa no se presenta como si valiera cero pesos", () => {
    expect(saleTotalDop({ total: 10000, sale_currency: "USD", exchange_rate: null })).toBeNull();
  });
});
