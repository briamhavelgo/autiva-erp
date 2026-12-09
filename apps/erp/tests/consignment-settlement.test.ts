import { describe, expect, it } from "vitest";
import { activeSettlement, parseSettlementPayment, settlementBalance, settlementErrorMessage } from "../src/lib/consignment-settlement";

function toForm(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}
const TODAY = "2026-11-13";
const PAYMENT_ID = "12345678-1234-4234-8234-123456789012";
const NEXT_PAYMENT_ID = "22345678-1234-4234-8234-123456789012";
const base = { payment_id: PAYMENT_ID, settlement_id: "s-1", amount: "400000", method: "cash", cash_box_id: "box-1" };

describe("settlementErrorMessage", () => {
  it("muestra las reglas de negocio del RPC", () => {
    expect(settlementErrorMessage({ code: "23514", message: "La consignación aún no figura como vendida; factura la orden antes de liquidar" }))
      .toBe("La consignación aún no figura como vendida; factura la orden antes de liquidar");
    expect(settlementErrorMessage({ code: "42501", message: "El usuario no puede liquidar consignaciones de este concesionario" }))
      .toBe("El usuario no puede liquidar consignaciones de este concesionario");
  });

  it("oculta errores internos de la base de datos", () => {
    expect(settlementErrorMessage({ code: "XX000", message: "relation public.x does not exist" }))
      .toBe("No se pudo completar la operación. Intenta de nuevo.");
    expect(settlementErrorMessage(null, "No se pudo registrar el pago.")).toBe("No se pudo registrar el pago.");
  });
});

describe("activeSettlement", () => {
  it("ignora las anuladas y devuelve la vigente", () => {
    const rows = [{ id: "a", status: "void" }, { id: "b", status: "open" }];
    expect(activeSettlement(rows)?.id).toBe("b");
  });

  it("devuelve null cuando solo hay anuladas o ninguna", () => {
    expect(activeSettlement([{ id: "a", status: "void" }])).toBeNull();
    expect(activeSettlement([])).toBeNull();
  });
});

describe("settlementBalance", () => {
  it("resta lo pagado y deja el pendiente", () => {
    expect(settlementBalance(950000, [{ amount: 400000, status: "active" }])).toEqual({ paid: 400000, pending: 550000 });
  });

  it("no cuenta los pagos anulados", () => {
    expect(settlementBalance(950000, [{ amount: 400000, status: "active" }, { amount: 550000, status: "void" }]))
      .toEqual({ paid: 400000, pending: 550000 });
  });

  it("llega a cero exacto sin errores de coma flotante", () => {
    const payments = [{ amount: 0.1, status: "active" }, { amount: 0.2, status: "active" }];
    expect(settlementBalance(0.3, payments)).toEqual({ paid: 0.3, pending: 0 });
  });
});

describe("parseSettlementPayment", () => {
  it("acepta un pago en efectivo desde una caja", () => {
    const r = parseSettlementPayment(toForm({ ...base, payment_date: "2026-11-12", note: " Adelanto " }), TODAY);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.payment).toEqual({
      payment_id: PAYMENT_ID, settlement_id: "s-1", amount: 400000, payment_date: "2026-11-12", method: "cash",
      cash_box_id: "box-1", bank_account_id: null, exchange_rate: null, note: "Adelanto"
    });
  });

  it("una transferencia usa la cuenta bancaria, descarta la caja y acepta tasa USD", () => {
    const r = parseSettlementPayment(toForm({ payment_id: PAYMENT_ID, settlement_id: "s-1", amount: "550000", method: "transfer", bank_account_id: "bank-1", cash_box_id: "box-1", exchange_rate: "60.5" }), TODAY);
    expect(r.ok && r.payment).toMatchObject({ method: "transfer", cash_box_id: null, bank_account_id: "bank-1", exchange_rate: 60.5, payment_date: TODAY });
  });

  it.each([
    [{ ...base, amount: "" }, "monto"],
    [{ ...base, amount: "0" }, "monto"],
    [{ ...base, amount: "-5" }, "monto"],
    [{ ...base, amount: "100.005" }, "decimales"],
    [{ ...base, payment_date: "2026-11-14" }, "futura"],
    [{ ...base, payment_date: "ayer" }, "fecha"],
    [{ ...base, method: "card" }, "medio"],
    [{ ...base, payment_id: "" }, "identificador"],
    [{ ...base, payment_id: "not-a-uuid" }, "identificador"],
    [{ ...base, cash_box_id: "" }, "caja"],
    [{ payment_id: PAYMENT_ID, settlement_id: "s-1", amount: "10", method: "check" }, "cuenta bancaria"],
    [{ ...base, settlement_id: "" }, "liquidación"],
    [{ ...base, note: "x".repeat(501) }, "nota"]
  ])("rechaza %j", (fields, fragment) => {
    const r = parseSettlementPayment(toForm(fields), TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain(fragment);
  });
});

describe("settlement payment idempotency key", () => {
  it("reuses a pending payment id and rotates it only after success", async () => {
    const values = new Map<string, string>();
    type TestStorage = {
      getItem(key: string): string | null;
      setItem(key: string, value: string): void;
      removeItem(key: string): void;
    };
    const storage: TestStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); }
    };
    const { getOrCreateSettlementPaymentId, resetSettlementPaymentId } =
      await import("../src/lib/consignment-settlement") as unknown as {
        getOrCreateSettlementPaymentId?: (storage: TestStorage, settlementId: string, createId: () => string) => string;
        resetSettlementPaymentId?: (storage: TestStorage, settlementId: string, createId: () => string) => string;
      };

    expect(typeof getOrCreateSettlementPaymentId).toBe("function");
    expect(typeof resetSettlementPaymentId).toBe("function");
    if (!getOrCreateSettlementPaymentId || !resetSettlementPaymentId) return;

    let generated = 0;
    const createId = () => (++generated === 1 ? PAYMENT_ID : NEXT_PAYMENT_ID);
    expect(getOrCreateSettlementPaymentId(storage, "s-1", createId)).toBe(PAYMENT_ID);
    expect(getOrCreateSettlementPaymentId(storage, "s-1", createId)).toBe(PAYMENT_ID);
    expect(generated).toBe(1);
    expect(resetSettlementPaymentId(storage, "s-1", createId)).toBe(NEXT_PAYMENT_ID);
    expect(getOrCreateSettlementPaymentId(storage, "s-1", createId)).toBe(NEXT_PAYMENT_ID);
    expect(generated).toBe(2);
  });
});
