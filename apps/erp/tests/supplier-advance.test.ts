import { describe, expect, it } from "vitest";
import {
  advanceAvailable,
  advanceErrorMessage,
  advanceStatus,
  eligiblePayablesForAdvance,
  fetchAllPages,
  parseAdvanceApplication,
  parseSupplierAdvance,
  proposedApplicationAmount
} from "../src/lib/supplier-advance";

const id = (n: number) => `a1d0a0a0-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`;

describe("estado del anticipo", () => {
  it("se calcula con lo aplicado", () => {
    expect(advanceStatus({ amount: 600, applied: 0, recordStatus: "active" })).toBe("new");
    expect(advanceStatus({ amount: 600, applied: 400, recordStatus: "active" })).toBe("partial");
    expect(advanceStatus({ amount: 600, applied: 600, recordStatus: "active" })).toBe("applied");
    expect(advanceStatus({ amount: 0.3, applied: 0.1 + 0.2, recordStatus: "active" })).toBe("applied");
    expect(advanceStatus({ amount: 600, applied: 0, recordStatus: "voided" })).toBe("voided");
  });

  it("calcula lo disponible sin errores de centavos", () => {
    expect(advanceAvailable(600, 400)).toBe(200);
    expect(advanceAvailable(0.3, 0.1 + 0.2)).toBe(0);
    expect(advanceAvailable(100, 150)).toBe(0);
  });
});

describe("aplicar un anticipo", () => {
  const advance = { supplier_id: "s1", currency: "DOP" };
  const payable = (overrides: Partial<{ id: string; supplier_id: string | null; currency: string; status: string; remaining: number }>) => ({
    id: "p", supplier_id: "s1", currency: "DOP", status: "open", remaining: 100, ...overrides
  });

  it("solo ofrece cuentas abiertas, del mismo proveedor y moneda, con saldo", () => {
    const rows = [
      payable({ id: "ok" }),
      payable({ id: "otro-proveedor", supplier_id: "s2" }),
      payable({ id: "sin-proveedor", supplier_id: null }),
      payable({ id: "dolares", currency: "USD" }),
      payable({ id: "pagada", status: "paid" }),
      payable({ id: "sin-saldo", remaining: 0 })
    ];
    expect(eligiblePayablesForAdvance(advance, rows).map((row) => row.id)).toEqual(["ok"]);
  });

  it("propone lo menor entre lo disponible y lo pendiente", () => {
    expect(proposedApplicationAmount(200, 1000)).toBe(200);
    expect(proposedApplicationAmount(600, 150.5)).toBe(150.5);
  });

  it("lee el formulario de aplicación", () => {
    const ok = parseAdvanceApplication({ payment_id: id(1), advance_id: id(2), payable_id: id(3), applied_on: "2026-11-12", amount: "400", note: "" });
    expect(ok).toEqual({ ok: true, data: { paymentId: id(1), advanceId: id(2), payableId: id(3), appliedOn: "2026-11-12", amount: 400, note: null } });
    expect(parseAdvanceApplication({ payment_id: id(1), advance_id: id(2), payable_id: "", applied_on: "2026-11-12", amount: "400" })).toEqual({ ok: false, error: "Elige la cuenta por pagar" });
    expect(parseAdvanceApplication({ payment_id: id(1), advance_id: id(2), payable_id: id(3), applied_on: "2026-02-31", amount: "400" })).toEqual({ ok: false, error: "La fecha de aplicación no es válida" });
    expect(parseAdvanceApplication({ payment_id: id(1), advance_id: id(2), payable_id: id(3), applied_on: "2026-11-12", amount: "0" })).toEqual({ ok: false, error: "El monto a aplicar debe ser mayor que cero" });
  });

  it("rechaza importes subcentavo y fuera del rango de numeric(14, 2)", () => {
    const base = { payment_id: id(1), advance_id: id(2), payable_id: id(3), applied_on: "2026-11-12" };
    expect(parseAdvanceApplication({ ...base, amount: "10.005" })).toMatchObject({ ok: false });
    expect(parseAdvanceApplication({ ...base, amount: "1000000000000" })).toMatchObject({ ok: false });
    expect(parseAdvanceApplication({ ...base, amount: "999999999999.99" })).toMatchObject({ ok: true });
  });
});

describe("registrar un anticipo", () => {
  const base = { advance_id: id(1), supplier_id: id(2), advance_date: "2026-11-10", amount: "600", method: "transfer", bank_account_id: id(3), reference: "TRF-100", note: "" };

  it("lee una transferencia desde un banco", () => {
    expect(parseSupplierAdvance(base)).toEqual({
      ok: true,
      data: { advanceId: id(1), supplierId: id(2), advanceDate: "2026-11-10", amount: 600, method: "transfer", cashBoxId: null, bankAccountId: id(3), exchangeRate: null, reference: "TRF-100", note: null }
    });
  });

  it("el efectivo sale de una caja y descarta el banco", () => {
    const result = parseSupplierAdvance({ ...base, method: "cash", cash_box_id: id(4) });
    expect(result).toMatchObject({ ok: true, data: { method: "cash", cashBoxId: id(4), bankAccountId: null } });
  });

  it("exige el origen del dinero según el método", () => {
    expect(parseSupplierAdvance({ ...base, bank_account_id: "" })).toEqual({ ok: false, error: "Selecciona la cuenta bancaria de donde sale el anticipo" });
    expect(parseSupplierAdvance({ ...base, method: "cash", bank_account_id: "" })).toEqual({ ok: false, error: "Selecciona la caja de donde sale el efectivo" });
  });

  it("rechaza proveedor vacío, monto en cero, método inválido y fecha imposible", () => {
    expect(parseSupplierAdvance({ ...base, supplier_id: "" })).toEqual({ ok: false, error: "Elige el proveedor" });
    expect(parseSupplierAdvance({ ...base, amount: "0" })).toEqual({ ok: false, error: "El monto del anticipo debe ser mayor que cero" });
    expect(parseSupplierAdvance({ ...base, method: "credit" })).toEqual({ ok: false, error: "Elige cómo se entrega el anticipo" });
    expect(parseSupplierAdvance({ ...base, advance_date: "2026-02-30" })).toEqual({ ok: false, error: "La fecha del anticipo no es válida" });
  });

  it("rechaza importes subcentavo y fuera del rango de numeric(14, 2)", () => {
    expect(parseSupplierAdvance({ ...base, amount: "10.005" })).toMatchObject({ ok: false });
    expect(parseSupplierAdvance({ ...base, amount: "1000000000000" })).toMatchObject({ ok: false });
    expect(parseSupplierAdvance({ ...base, amount: "0.29" })).toMatchObject({ ok: true });
    expect(parseSupplierAdvance({ ...base, amount: "999999999999.99" })).toMatchObject({ ok: true });
  });

  it("conserva la tasa de un anticipo en dólares", () => {
    expect(parseSupplierAdvance({ ...base, exchange_rate: "58.25" })).toMatchObject({ ok: true, data: { exchangeRate: 58.25 } });
  });

  it("valida la tasa contra numeric(14, 6) sin redondear", () => {
    expect(parseSupplierAdvance({ ...base, exchange_rate: "58.1234567" })).toMatchObject({ ok: false });
    expect(parseSupplierAdvance({ ...base, exchange_rate: "58.123456" })).toMatchObject({ ok: true, data: { exchangeRate: 58.123456 } });
    expect(parseSupplierAdvance({ ...base, exchange_rate: "99999999.999999" })).toMatchObject({ ok: true });
    expect(parseSupplierAdvance({ ...base, exchange_rate: "100000000" })).toMatchObject({ ok: false });
  });
});

describe("lectura de aplicaciones de anticipos", () => {
  it("recorre todas las páginas en lugar de truncar en 5000", async () => {
    const rows = Array.from({ length: 5_001 }, (_, index) => ({ advance_id: id(1), amount: 1 }));
    const results = await fetchAllPages(async (from, to) => ({
      data: rows.slice(from, to + 1),
      error: null
    }), "lectura fallida");
    expect(results).toHaveLength(5_001);
  });

  it("falla cerrada si una página de aplicaciones no se pudo leer", async () => {
    await expect(fetchAllPages(async () => ({
      data: null,
      error: new Error("lectura fallida")
    }), "No se pudieron leer las aplicaciones de anticipos.")).rejects.toThrow("No se pudieron leer las aplicaciones de anticipos.");
  });
});

describe("mensajes de error", () => {
  it("explica la regla contable que falta", () => {
    expect(advanceErrorMessage({ message: "No hay reglas contables para el evento supplier_advance." })).toContain("Anticipos a proveedores");
  });

  it("traduce los errores de la base y deja pasar los que ya vienen en español", () => {
    expect(advanceErrorMessage({ message: "The cash box does not have enough balance for this advance" })).toBe("La caja no tiene saldo suficiente para este anticipo");
    expect(advanceErrorMessage({ message: "La aplicación excede el saldo del anticipo" })).toBe("La aplicación excede el saldo del anticipo");
    expect(advanceErrorMessage(null, "Falló")).toBe("Falló");
  });
});
