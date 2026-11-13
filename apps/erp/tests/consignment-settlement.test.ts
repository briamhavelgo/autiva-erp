import { describe, expect, it } from "vitest";
import { activeSettlement, parseSettlementPayment, settlementBalance, settlementErrorMessage } from "../src/lib/consignment-settlement";

function toForm(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}
const TODAY = "2026-11-13";
const base = { settlement_id: "s-1", amount: "400000", method: "cash", cash_box_id: "box-1" };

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
      settlement_id: "s-1", amount: 400000, payment_date: "2026-11-12", method: "cash",
      cash_box_id: "box-1", bank_account_id: null, note: "Adelanto"
    });
  });

  it("una transferencia usa la cuenta bancaria y descarta la caja", () => {
    const r = parseSettlementPayment(toForm({ settlement_id: "s-1", amount: "550000", method: "transfer", bank_account_id: "bank-1", cash_box_id: "box-1" }), TODAY);
    expect(r.ok && r.payment).toMatchObject({ method: "transfer", cash_box_id: null, bank_account_id: "bank-1", payment_date: TODAY });
  });

  it.each([
    [{ ...base, amount: "" }, "monto"],
    [{ ...base, amount: "0" }, "monto"],
    [{ ...base, amount: "-5" }, "monto"],
    [{ ...base, amount: "100.005" }, "decimales"],
    [{ ...base, payment_date: "2026-11-14" }, "futura"],
    [{ ...base, payment_date: "ayer" }, "fecha"],
    [{ ...base, method: "card" }, "medio"],
    [{ ...base, cash_box_id: "" }, "caja"],
    [{ settlement_id: "s-1", amount: "10", method: "check" }, "cuenta bancaria"],
    [{ ...base, settlement_id: "" }, "liquidación"],
    [{ ...base, note: "x".repeat(501) }, "nota"]
  ])("rechaza %j", (fields, fragment) => {
    const r = parseSettlementPayment(toForm(fields), TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain(fragment);
  });
});
