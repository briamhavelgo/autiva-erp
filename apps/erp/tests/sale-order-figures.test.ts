import { describe, expect, it } from "vitest";
import { chargeableFeesTotal, computeOrderFigures, contractDraftLabel, type OrderFiguresInput } from "../src/lib/sale-order-figures";
import { groupSaleOrderFees } from "../src/lib/sale-fee-presentation";

describe("chargeableFeesTotal", () => {
  it("usa el total cobrable cuando la orden tiene filas de cargos", () => {
    expect(chargeableFeesTotal({ chargeableCount: 2, chargeableTotal: 10000 }, { placa: 5, marbete: 5, co2: 5 })).toBe(10000);
  });

  it("cae a las columnas heredadas cuando no hay filas de cargos", () => {
    expect(chargeableFeesTotal({ chargeableCount: 0, chargeableTotal: 0 }, { placa: 79194.5, marbete: 1500, co2: 4658.5 })).toBe(85353);
  });

  it("devuelve 0 sin cargos de ningún tipo", () => {
    expect(chargeableFeesTotal({ chargeableCount: 0, chargeableTotal: 0 }, {})).toBe(0);
  });

  it("una orden de cargos informativos (sin cobrables) con fila no suma los heredados", () => {
    expect(chargeableFeesTotal({ chargeableCount: 0, chargeableTotal: 0 }, { placa: 0, marbete: 0, co2: 0 })).toBe(0);
  });
});

function input(overrides: Partial<OrderFiguresInput> = {}): OrderFiguresInput {
  return { salePrice: 1990163, chargeableFees: 0, storedTotal: 1990163, downPayment: 400000, legPrincipals: [1590163], financedAmount: 1590163, tradeInAmount: 0, ...overrides };
}

describe("computeOrderFigures", () => {
  it("permite emitir un borrador descuadrado y conserva la banda BORRADOR", () => {
    const figures = computeOrderFigures(input({ downPayment: 100000 }));
    expect(figures.reconciled).toBe(false);
    expect(contractDraftLabel("draft")).toBe("BORRADOR");
  });

  it("reconcilia una orden DOP aunque el cargo cobrable esté expresado en USD", () => {
    const fee = groupSaleOrderFees([{ concept: "placa", mode: "additional", currency: "USD", amount: 100, base_amount: 5900 }]);
    const figures = computeOrderFigures(input({
      salePrice: 100000,
      storedTotal: 105900,
      chargeableFees: chargeableFeesTotal({ chargeableCount: fee.chargeable.length, chargeableTotal: fee.chargeableTotal }, {}),
      downPayment: 10000,
      legPrincipals: [95900],
      financedAmount: 95900
    }));

    expect(fee.chargeableTotal).toBe(5900);
    expect(figures.reconciled).toBe(true);
  });

  it("mantiene el mismo total para cargos DOP cuyo base_amount coincide con amount", () => {
    const fee = groupSaleOrderFees([{ concept: "placa", mode: "additional", currency: "DOP", amount: 5900, base_amount: 5900 }]);
    expect(fee.chargeableTotal).toBe(5900);
  });

  it("cuadra una venta financiada: inicial + tramos = total", () => {
    const figures = computeOrderFigures(input());
    expect(figures).toMatchObject({ total: 1990163, financed: 1590163, difference: 0, reconciled: true, problem: null });
  });

  it("incluye la permuta en lo que cubre el total", () => {
    const figures = computeOrderFigures(input({ downPayment: 100000, tradeInAmount: 300000 }));
    expect(figures.reconciled).toBe(true);
    expect(figures.tradeIn).toBe(300000);
    expect(figures.settled).toBe(1990163);
  });

  it("cuadra un contado con permuta sin tramos", () => {
    const figures = computeOrderFigures(input({ downPayment: 1590163, legPrincipals: [], financedAmount: 0, tradeInAmount: 400000 }));
    expect(figures).toMatchObject({ financed: 0, reconciled: true });
  });

  it("suma varias financieras y el crédito del dealer", () => {
    const figures = computeOrderFigures(input({ downPayment: 150000, legPrincipals: [1000000, 590163, 250000], financedAmount: 0 }));
    expect(figures.financed).toBe(1840163);
    expect(figures.reconciled).toBe(true);
  });

  it("usa el monto financiado guardado cuando la orden no tiene tramos", () => {
    const figures = computeOrderFigures(input({ legPrincipals: [], financedAmount: 1590163 }));
    expect(figures.financed).toBe(1590163);
    expect(figures.reconciled).toBe(true);
  });

  it("suma los cargos cobrables al total comercial", () => {
    const figures = computeOrderFigures(input({ chargeableFees: 10000, storedTotal: 2000163, downPayment: 410000 }));
    expect(figures).toMatchObject({ total: 2000163, reconciled: true });
  });

  it("calcula el total cuando la orden no lo trae", () => {
    const figures = computeOrderFigures(input({ storedTotal: null, chargeableFees: 10000, downPayment: 410000 }));
    expect(figures.total).toBe(2000163);
    expect(figures.reconciled).toBe(true);
  });

  it("avisa cuando falta cubrir importe", () => {
    const figures = computeOrderFigures(input({ downPayment: 100000 }));
    expect(figures.reconciled).toBe(false);
    expect(figures.difference).toBe(300000);
    expect(figures.problem).toMatch(/no cuadran.*falta cubrir 300,000\.00/);
  });

  it("avisa cuando los pagos exceden el total", () => {
    const figures = computeOrderFigures(input({ downPayment: 500000 }));
    expect(figures.difference).toBe(-100000);
    expect(figures.problem).toMatch(/exceden el total en 100,000\.00/);
  });

  it("avisa cuando el total guardado no es precio más cargos", () => {
    const figures = computeOrderFigures(input({ storedTotal: 2000000, downPayment: 409837, chargeableFees: 0 }));
    expect(figures.reconciled).toBe(false);
    expect(figures.problem).toMatch(/no es el precio más los cargos cobrables/);
  });

  it("no acumula errores de coma flotante", () => {
    const figures = computeOrderFigures(input({ salePrice: 0.1 + 0.2, storedTotal: 0.3, downPayment: 0.1, legPrincipals: [0.2], financedAmount: 0 }));
    expect(figures.reconciled).toBe(true);
  });

  it("una orden sin forma de pago no cuadra", () => {
    const figures = computeOrderFigures(input({ downPayment: 0, legPrincipals: [], financedAmount: 0 }));
    expect(figures.reconciled).toBe(false);
    expect(figures.difference).toBe(1990163);
  });
});
