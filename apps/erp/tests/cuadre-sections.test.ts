import { describe, expect, it } from "vitest";
import { buildInvoiceBlock, buildPaymentCalendars } from "../src/lib/cuadre-sections";

const leg = (position: number, over: Record<string, unknown> = {}) => ({
  id: `leg-${position}`,
  position,
  creditor_kind: "external" as const,
  entity_name: position === 1 ? "Banco Caribe" : "Alfa Global",
  principal: 0,
  annual_rate: 0,
  term_months: 0,
  ...over
});

describe("buildInvoiceBlock (bloque FACTURA del cuadre)", () => {
  it("banco con avance: avance + financiamiento = monto factura", () => {
    // Cuadre real: precio 949,999, avance 200,000, financia el banco 749,999.
    const block = buildInvoiceBlock({
      total: 949999, downPayment: 200000, tradeIn: 0, financedAmount: 749999,
      legs: [leg(1, { principal: 749999 })]
    });
    expect(block.lines).toEqual([
      { label: "Avance a compra", amount: 200000 },
      { label: "Monto financiamiento", amount: 749999 },
      { label: "Monto factura", amount: 949999 }
    ]);
    expect(block.reconciled).toBe(true);
    expect(block.financierLabel).toBe("Banco Caribe");
  });

  it("con pago adicional: el avance de la factura es la inicial más el adicional", () => {
    // Cuadre real: precio 1,000,000, inicial 228,000, adicional 22,000 a Alfa, banco 750,000.
    const block = buildInvoiceBlock({
      total: 1000000, downPayment: 228000, tradeIn: 0, financedAmount: 772000,
      legs: [leg(1, { principal: 750000 }), leg(2, { principal: 22000 })]
    });
    expect(block.lines[0]).toEqual({ label: "Avance a compra", amount: 250000 });
    expect(block.lines.map((line) => line.label)).toEqual([
      "Avance a compra", "Cuota inicial", "Financiamiento adicional Alfa Global", "Monto financiamiento", "Monto factura"
    ]);
    expect(block.invoiceTotal).toBe(1000000);
    expect(block.reconciled).toBe(true);
  });

  it("sin banco factura la financiera adicional y conserva su calendario", () => {
    const legs = [leg(1, { entity_name: "Alfa Global", principal: 22000, term_months: 6 })];
    const block = buildInvoiceBlock({ total: 100000, downPayment: 78000, tradeIn: 0, financedAmount: 22000, legs });
    const calendars = buildPaymentCalendars({
      legs, charges: [], orderNo: "OV-4", saleDate: "2026-03-11",
      total: 100000, downPayment: 78000, tradeIn: 0
    });

    expect(block.financierLabel).toBe("Alfa Global");
    expect(block.lines.find((line) => line.label === "Monto financiamiento")?.amount).toBe(22000);
    expect(calendars).toHaveLength(1);
    expect(calendars[0]?.financierLabel).toBe("Alfa Global");
    expect(calendars[0]?.rows).toHaveLength(6);
    expect(calendars[0]?.total).toBe(22000);
  });

  it("con permuta la desglosa dentro del avance", () => {
    const block = buildInvoiceBlock({
      total: 980000, downPayment: 0, tradeIn: 290000, financedAmount: 690000,
      legs: [leg(1, { principal: 690000 })]
    });
    expect(block.lines[0]).toEqual({ label: "Avance a compra", amount: 290000 });
    expect(block.lines.some((line) => line.label.includes("Permuta") && line.amount === 290000)).toBe(true);
  });

  it("al contado el financiamiento es cero y la factura es el avance", () => {
    const block = buildInvoiceBlock({ total: 1000000, downPayment: 1000000, tradeIn: 0, financedAmount: 0, legs: [] });
    expect(block.lines).toEqual([
      { label: "Avance a compra", amount: 1000000 },
      { label: "Monto financiamiento", amount: 0 },
      { label: "Monto factura", amount: 1000000 }
    ]);
  });

  it("sin tramos (ventas anteriores) usa el monto financiado guardado", () => {
    const block = buildInvoiceBlock({ total: 500000, downPayment: 100000, tradeIn: 0, financedAmount: 400000, legs: [] });
    expect(block.lines[0]?.amount).toBe(100000);
    expect(block.lines[1]?.amount).toBe(400000);
  });

  it("avisa si el financiamiento supera el total", () => {
    const block = buildInvoiceBlock({ total: 100, downPayment: 0, tradeIn: 0, financedAmount: 150, legs: [leg(1, { principal: 150 })] });
    expect(block.reconciled).toBe(false);
  });
});

describe("buildPaymentCalendars (calendario de pagos adicionales)", () => {
  it("el adicional de 22,000 a 6 meses sin interés son 6 pagos que suman el principal", () => {
    // Cuadre real: seis pagos de 3,666.67 a Alfa Global.
    const calendars = buildPaymentCalendars({
      legs: [leg(1, { principal: 750000, annual_rate: 12, term_months: 60 }), leg(2, { principal: 22000, annual_rate: 0, term_months: 6 })],
      charges: [], orderNo: "OV-1", saleDate: "2026-03-11",
      total: 1000000, downPayment: 228000, tradeIn: 0
    });
    expect(calendars).toHaveLength(1);
    const [alfa] = calendars;
    expect(alfa?.financierLabel).toBe("Alfa Global");
    expect(alfa?.rows).toHaveLength(6);
    expect(alfa?.rows[0]).toEqual({ number: 1, dueDate: "2026-04-11", amount: 3666.67 });
    // Como en el cuadre real: el mismo día de cada mes (11 de abril, 11 de mayo, 11 de junio...), no cada 30 días.
    expect(alfa?.rows.map((row) => row.dueDate)).toEqual(["2026-04-11", "2026-05-11", "2026-06-11", "2026-07-11", "2026-08-11", "2026-09-11"]);
    expect(alfa?.total).toBe(22000);
  });

  it("el tramo principal no lleva calendario y un tramo sin plazo tampoco", () => {
    const calendars = buildPaymentCalendars({
      legs: [leg(1, { principal: 100, term_months: 12 }), leg(2, { principal: 50, term_months: 0 })],
      charges: [], orderNo: "OV-2", saleDate: "2026-03-11",
      total: 150, downPayment: 0, tradeIn: 0
    });
    expect(calendars).toEqual([]);
  });

  it("los gastos financiados sin interés se reparten en las cuotas del tramo", () => {
    const calendars = buildPaymentCalendars({
      legs: [leg(1, { principal: 100 }), leg(2, { principal: 600, annual_rate: 0, term_months: 6 })],
      charges: [{ leg_id: "leg-2", mode: "financed", interest_on_charge: false, total_amount: 60 }],
      orderNo: "OV-3", saleDate: "2026-03-11",
      total: 700, downPayment: 0, tradeIn: 0
    });
    expect(calendars[0]?.total).toBe(660);
    expect(calendars[0]?.rows).toHaveLength(6);
  });

  it("una fecha de venta inválida no genera calendarios", () => {
    expect(buildPaymentCalendars({
      legs: [leg(1), leg(2, { principal: 10, term_months: 2 })], charges: [], orderNo: "x", saleDate: "no",
      total: 10, downPayment: 0, tradeIn: 0
    })).toEqual([]);
  });
});
