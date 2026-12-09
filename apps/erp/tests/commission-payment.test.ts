import { describe, expect, it } from "vitest";
import { parseCommissionPayment } from "@/lib/commission-payment";

function makeForm(entries: Record<string, string>) {
  const form = new FormData();
  for (const [k, v] of Object.entries(entries)) form.set(k, v);
  return form;
}

const VALID_COMM_ID = "11111111-1111-4111-8111-111111111111";
const VALID_BOX_ID = "22222222-2222-4222-8222-222222222222";
const VALID_BANK_ID = "33333333-3333-4333-8333-333333333333";

describe("parseCommissionPayment", () => {
  it("acepta pago en efectivo con caja y referencia", () => {
    const res = parseCommissionPayment(
      makeForm({
        commission_id: VALID_COMM_ID,
        payment_date: "2026-12-09",
        method: "cash",
        cash_box_id: VALID_BOX_ID,
        reference: "REC-01",
        note: "Liquidación noviembre"
      }),
      "2026-12-09"
    );
    expect(res).toEqual({
      ok: true,
      payment: {
        commission_id: VALID_COMM_ID,
        payment_date: "2026-12-09",
        method: "cash",
        cash_box_id: VALID_BOX_ID,
        bank_account_id: null,
        exchange_rate: null,
        reference: "REC-01",
        note: "Liquidación noviembre"
      }
    });
  });

  it("acepta transferencia bancaria con tasa USD", () => {
    const res = parseCommissionPayment(
      makeForm({
        commission_id: VALID_COMM_ID,
        payment_date: "2026-12-09",
        method: "transfer",
        bank_account_id: VALID_BANK_ID,
        exchange_rate: "60.25"
      }),
      "2026-12-09"
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.payment.bank_account_id).toBe(VALID_BANK_ID);
      expect(res.payment.cash_box_id).toBeNull();
      expect(res.payment.exchange_rate).toBe(60.25);
    }
  });

  it("rechaza fecha futura o tasa inválida", () => {
    const future = parseCommissionPayment(
      makeForm({
        commission_id: VALID_COMM_ID,
        payment_date: "2026-12-10",
        method: "cash",
        cash_box_id: VALID_BOX_ID
      }),
      "2026-12-09"
    );
    expect(future).toEqual({ ok: false, error: "La fecha del pago no puede ser futura" });

    const badRate = parseCommissionPayment(
      makeForm({
        commission_id: VALID_COMM_ID,
        payment_date: "2026-12-09",
        method: "transfer",
        bank_account_id: VALID_BANK_ID,
        exchange_rate: "0"
      }),
      "2026-12-09"
    );
    expect(badRate).toEqual({ ok: false, error: "La tasa DOP por USD debe ser mayor que cero" });
  });
});
