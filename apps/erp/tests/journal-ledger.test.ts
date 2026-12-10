import { describe, expect, it } from "vitest";
import { buildLedger, entryTotals, fromCents, normalSide, openingBalance, sourceLink, sourceTypeLabel, toCents, uniqueIds } from "../src/lib/journal-ledger";

const line = (lineId: string, entryDate: string, debit: number, credit: number, entryId = "e-" + lineId) => ({
  lineId, entryId, entryDate, description: "d", debitCents: toCents(debit), creditCents: toCents(credit)
});

describe("importes en centavos", () => {
  it("evita los errores de coma flotante", () => {
    expect(toCents("0.1") + toCents("0.2")).toBe(30);
    expect(toCents(19901.63)).toBe(1990163);
    expect(fromCents(1990163)).toBe(19901.63);
    expect(toCents(null)).toBe(0);
  });
});

describe("lado normal", () => {
  it("activos y gastos por el débito; el resto por el crédito", () => {
    expect(normalSide("asset")).toBe("debit");
    expect(normalSide("expense")).toBe("debit");
    expect(normalSide("liability")).toBe("credit");
    expect(normalSide("equity")).toBe("credit");
    expect(normalSide("income")).toBe("credit");
  });
});

describe("libro mayor", () => {
  it("una cuenta de activo acumula débitos menos créditos", () => {
    const ledger = buildLedger("asset", toCents(1000), [line("1", "2026-11-02", 500, 0), line("2", "2026-11-03", 0, 200)]);
    expect(ledger.rows.map((row) => fromCents(row.balanceCents))).toEqual([1500, 1300]);
    expect(fromCents(ledger.closingCents)).toBe(1300);
    expect(fromCents(ledger.totalDebitCents)).toBe(500);
    expect(fromCents(ledger.totalCreditCents)).toBe(200);
  });

  it("una cuenta de ingreso acumula créditos menos débitos", () => {
    const ledger = buildLedger("income", 0, [line("1", "2026-11-02", 0, 1000), line("2", "2026-11-03", 300, 0)]);
    expect(ledger.rows.map((row) => fromCents(row.balanceCents))).toEqual([1000, 700]);
  });

  it("ordena por fecha, asiento y línea sin importar el orden de entrada", () => {
    const ledger = buildLedger("asset", 0, [line("b", "2026-11-03", 10, 0, "e2"), line("a", "2026-11-02", 5, 0, "e1"), line("c", "2026-11-03", 1, 0, "e2")]);
    expect(ledger.rows.map((row) => row.lineId)).toEqual(["a", "b", "c"]);
  });

  it("el saldo inicial sale de los movimientos previos y el cierre cuadra", () => {
    const opening = openingBalance("asset", toCents(2500.5), toCents(1000.25));
    expect(fromCents(opening)).toBe(1500.25);
    const ledger = buildLedger("asset", opening, [line("1", "2026-11-02", 100.1, 0), line("2", "2026-11-03", 0, 50.05)]);
    expect(fromCents(ledger.closingCents)).toBe(1550.3);
    expect(ledger.closingCents).toBe(ledger.openingCents + ledger.totalDebitCents - ledger.totalCreditCents);
  });

  it("un saldo del lado contrario queda negativo", () => {
    expect(buildLedger("asset", 0, [line("1", "2026-11-02", 0, 80)]).closingCents).toBe(-8000);
  });

  it("sin movimientos devuelve el saldo inicial", () => {
    const ledger = buildLedger("liability", 5000, []);
    expect(ledger).toMatchObject({ openingCents: 5000, closingCents: 5000, rows: [] });
  });
});

describe("asientos", () => {
  it("un asiento cuadra cuando débitos y créditos coinciden al centavo", () => {
    expect(entryTotals([{ debitCents: 118000, creditCents: 0 }, { debitCents: 0, creditCents: 100000 }, { debitCents: 0, creditCents: 18000 }]).balanced).toBe(true);
    expect(entryTotals([{ debitCents: 100, creditCents: 0 }, { debitCents: 0, creditCents: 99 }]).balanced).toBe(false);
  });
});

describe("origen del asiento", () => {
  it("etiquetas conocidas y desconocidas", () => {
    expect(sourceTypeLabel("invoice_revenue")).toBe("Factura de venta");
    expect(sourceTypeLabel("manual_transaction")).toBe("Movimiento de banco o caja");
    expect(sourceTypeLabel("petty_cash_disbursement")).toBe("Vale de caja chica");
    expect(sourceTypeLabel("petty_cash_replenishment")).toBe("Reposición de caja chica");
    expect(sourceTypeLabel(null)).toBe("Manual");
    expect(sourceTypeLabel("otro_origen")).toBe("otro_origen");
  });

  it("enlaza a la venta; sin venta, al vehículo; sin ninguno, nada", () => {
    expect(sourceLink({ orderId: "o1", orderNo: "OV-00008", vehicleId: "v1", vehicleLabel: "A-1", reference: null })).toEqual({ href: "/sales/o1", label: "Venta OV-00008" });
    expect(sourceLink({ orderId: null, orderNo: null, vehicleId: "v1", vehicleLabel: "A-1 · Honda", reference: null })).toEqual({ href: "/inventory/v1", label: "A-1 · Honda" });
    expect(sourceLink({ orderId: null, orderNo: null, vehicleId: null, vehicleLabel: null, reference: null })).toBeNull();
    expect(sourceLink(undefined)).toBeNull();
  });

  it("une identificadores sin repetir ni vacíos", () => {
    expect(uniqueIds(["a", "b", null], [undefined, "b", "c"], [])).toEqual(["a", "b", "c"]);
  });
});
