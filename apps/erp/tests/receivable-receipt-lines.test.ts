import { describe, expect, it } from "vitest";
import {
  groupReceiptPayments,
  hasCentPrecision,
  isValidMonetaryAmount,
  MAX_MONETARY_AMOUNT,
  newReceiptLineAmount,
  parseMonetaryInput,
  receiptLinesRemaining,
  receiptLinesTotal,
  receiptRowMethod,
  type ReceiptPaymentRecord
} from "@/lib/receivable-receipt-lines";
import { receiptLineId } from "@/lib/receivable-receipt-ids";
import { receiptErrorMessage } from "@/lib/receivable-receipt";

describe("totales de un recibo con varias formas de pago", () => {
  it("suma en centavos exactos y no cuenta montos vacíos o inválidos", () => {
    expect(receiptLinesTotal([{ amount: "0.10" }, { amount: "0.20" }])).toBe(0.3);
    expect(receiptLinesTotal([{ amount: "100" }, { amount: "" }, { amount: "abc" }, { amount: "-5" }])).toBe(100);
  });

  it("calcula lo que falta por repartir sin bajar de cero", () => {
    expect(receiptLinesRemaining(300, [{ amount: "100" }, { amount: "120" }])).toBe(80);
    expect(receiptLinesRemaining(100, [{ amount: "150" }])).toBe(0);
  });

  it("sugiere para la forma de pago nueva lo que aún no cubren las anteriores", () => {
    expect(newReceiptLineAmount(300, [{ amount: "100.50" }])).toBe("199.50");
    expect(newReceiptLineAmount(300, [{ amount: "300" }])).toBe("0.00");
  });

  it("acepta hasta dos decimales", () => {
    expect(hasCentPrecision(10.25)).toBe(true);
    expect(hasCentPrecision(0.1 + 0.2)).toBe(true);
    expect(hasCentPrecision(10.005)).toBe(false);
  });

  it("valida precisión de centavos y rango máximo representable en payments", () => {
    expect(MAX_MONETARY_AMOUNT).toBe(999_999_999_999.99);
    expect(isValidMonetaryAmount(10.0)).toBe(true);
    expect(isValidMonetaryAmount(0)).toBe(false);
    expect(isValidMonetaryAmount(0, { allowZero: true })).toBe(true);
    expect(isValidMonetaryAmount(10.005)).toBe(false);
    expect(isValidMonetaryAmount(10.005, { allowZero: true })).toBe(false);
    expect(isValidMonetaryAmount(999_999_999_999.99)).toBe(true);
    expect(isValidMonetaryAmount(999_999_999_999.99, { allowZero: true })).toBe(true);
    expect(isValidMonetaryAmount(1_000_000_000_000.0)).toBe(false);
    expect(isValidMonetaryAmount(1_000_000_000_000.0, { allowZero: true })).toBe(false);
    expect(isValidMonetaryAmount(-1, { allowZero: true })).toBe(false);
    expect(isValidMonetaryAmount(Number.NaN, { allowZero: true })).toBe(false);
    expect(isValidMonetaryAmount(Number.POSITIVE_INFINITY)).toBe(false);
    expect(receiptLinesTotal([{ amount: "100.10" }, { amount: "200.20" }, { amount: "0.05" }])).toBe(300.35);
    expect(parseMonetaryInput("999999999999.99")).toBe(999_999_999_999.99);
    expect(parseMonetaryInput("999999999999.98001")).toBeNull();
    expect(parseMonetaryInput("10.005")).toBeNull();
  });
});

const payment = (overrides: Partial<ReceiptPaymentRecord>): ReceiptPaymentRecord => ({
  id: "p1",
  receiptId: null,
  method: "cash",
  amount: 100,
  destination: "Caja DOP",
  reference: null,
  date: "2026-10-02",
  createdAt: "2026-10-02T10:00:00Z",
  itbisRetained: 0,
  note: null,
  createdBy: "Ana",
  canVoid: true,
  ...overrides
});

describe("historial de cobros agrupado por recibo", () => {
  it("junta las líneas de un recibo en una sola fila con el total", () => {
    const rows = groupReceiptPayments([
      payment({ id: "a", receiptId: "r1", amount: 100, itbisRetained: 10 }),
      payment({ id: "b", receiptId: "r1", method: "transfer", amount: 120.5, destination: "BHD", reference: "TRF-9", note: "Pago mixto" })
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "r1", receiptId: "r1", paymentId: null, amount: 220.5, itbisRetained: 10, note: "Pago mixto", canVoid: true });
    expect(rows[0]!.lines.map((line) => line.id)).toEqual(["a", "b"]);
  });

  it("deja los cobros anteriores, sin recibo, como filas sueltas que se anulan por su cobro", () => {
    const rows = groupReceiptPayments([payment({ id: "x" }), payment({ id: "y", amount: 50 })]);
    expect(rows.map((row) => [row.id, row.receiptId, row.paymentId])).toEqual([["x", null, "x"], ["y", null, "y"]]);
  });

  it("conserva el orden de aparición y mezcla recibos con cobros sueltos", () => {
    const rows = groupReceiptPayments([
      payment({ id: "a", receiptId: "r1" }),
      payment({ id: "solo" }),
      payment({ id: "b", receiptId: "r1" }),
      payment({ id: "c", receiptId: "r2" })
    ]);
    expect(rows.map((row) => row.id)).toEqual(["r1", "solo", "r2"]);
  });

  it("no se puede anular el recibo si alguna línea no se puede", () => {
    const rows = groupReceiptPayments([payment({ id: "a", receiptId: "r1" }), payment({ id: "b", receiptId: "r1", canVoid: false })]);
    expect(rows[0]!.canVoid).toBe(false);
  });

  it("rotula el método: el único, o «Mixto»", () => {
    const labels = { cash: "Efectivo", transfer: "Transferencia" };
    const single = groupReceiptPayments([payment({ id: "a" })])[0]!;
    const mixed = groupReceiptPayments([payment({ id: "a", receiptId: "r" }), payment({ id: "b", receiptId: "r", method: "transfer" })])[0]!;
    const sameMethod = groupReceiptPayments([payment({ id: "a", receiptId: "r" }), payment({ id: "b", receiptId: "r" })])[0]!;
    expect(receiptRowMethod(single, labels)).toBe("Efectivo");
    expect(receiptRowMethod(mixed, labels)).toBe("Mixto");
    expect(receiptRowMethod(sameMethod, labels)).toBe("Efectivo");
  });
});

describe("identificador de cada línea del recibo", () => {
  it("es un UUID v4 estable para el mismo recibo y posición", () => {
    const id = receiptLineId("11111111-1111-4111-8111-111111111111", 0);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(receiptLineId("11111111-1111-4111-8111-111111111111", 0)).toBe(id);
  });

  it("cambia con la posición y con el recibo", () => {
    const base = receiptLineId("11111111-1111-4111-8111-111111111111", 0);
    expect(receiptLineId("11111111-1111-4111-8111-111111111111", 1)).not.toBe(base);
    expect(receiptLineId("22222222-2222-4222-8222-222222222222", 0)).not.toBe(base);
  });
});

describe("mensajes de error del recibo", () => {
  it("traduce los errores propios del recibo", () => {
    expect(receiptErrorMessage({ message: "Receipt is not active for this dealer" })).toMatch(/ya está anulado/);
    expect(receiptErrorMessage({ message: "This payment belongs to a receipt; void the whole receipt" })).toMatch(/anula el recibo completo/);
    expect(receiptErrorMessage({ message: "Receipt idempotency key is already associated with different or voided data" })).toMatch(/otros datos/);
    expect(receiptErrorMessage({ message: "Receipt installment selection mode cannot be verified; consult current receipt state" })).toMatch(/consulta el estado actual/);
    expect(receiptErrorMessage({ message: "Invalid customer receipt details" })).toBe("Los datos del recibo no son válidos");
    expect(receiptErrorMessage({ message: "A receipt needs between one and ten payment lines" })).toMatch(/de una a diez/);
    expect(receiptErrorMessage({ message: "The payment method does not match its cash box or bank account" })).toMatch(/no coincide/);
  });
});
