import { describe, expect, it } from "vitest";
import { buildDgii607Text, type Dgii607Invoice } from "@/lib/dgii-607";
import {
  buildInvoice607PaymentSplit,
  convertTradeInToSaleCurrency,
  parseSaleTradeInForm,
  tradeInErrorMessage
} from "@/lib/sale-trade-in";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_OWNER_ID = "22222222-2222-4222-8222-222222222222";
const SOLD_VEHICLE_ID = "33333333-3333-4333-8333-333333333333";
const TRADE_VEHICLE_ID = "44444444-4444-4444-8444-444444444444";

function makeForm(entries: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
}

describe("convertTradeInToSaleCurrency", () => {
  it("keeps agreed value when currencies match", () => {
    expect(
      convertTradeInToSaleCurrency({
        agreedValue: 400_000,
        tradeInCurrency: "DOP",
        saleCurrency: "DOP"
      })
    ).toEqual({ ok: true, appliedAmount: 400_000, exchangeRate: null });
  });

  it("converts USD to DOP and DOP to USD rounding to cents", () => {
    expect(
      convertTradeInToSaleCurrency({
        agreedValue: 6_500,
        tradeInCurrency: "USD",
        saleCurrency: "DOP",
        exchangeRate: 60.25
      })
    ).toEqual({ ok: true, appliedAmount: 391_625, exchangeRate: 60.25 });

    expect(
      convertTradeInToSaleCurrency({
        agreedValue: 300_000,
        tradeInCurrency: "DOP",
        saleCurrency: "USD",
        exchangeRate: 60
      })
    ).toEqual({ ok: true, appliedAmount: 5_000, exchangeRate: 60 });
  });

  it("rejects cross-currency conversion without a positive exchange rate", () => {
    const res = convertTradeInToSaleCurrency({
      agreedValue: 6_500,
      tradeInCurrency: "USD",
      saleCurrency: "DOP",
      exchangeRate: 0
    });
    expect(res.ok).toBe(false);
  });
});

describe("parseSaleTradeInForm", () => {
  it("returns null when has_trade_in is not enabled and optional", () => {
    const res = parseSaleTradeInForm(makeForm({}), {
      saleCurrency: "DOP",
      customerId: CUSTOMER_ID,
      today: "2026-11-16"
    });
    expect(res).toEqual({ ok: true, tradeIn: null });
  });

  it("parses a new trade-in vehicle defaulting owner to buyer", () => {
    const res = parseSaleTradeInForm(
      makeForm({
        has_trade_in: "on",
        trade_in_mode: "new",
        trade_in_stock_no: "PRM-001",
        trade_in_vin: "1hgcm82633a004352",
        trade_in_make: "Honda",
        trade_in_model: "CR-V",
        trade_in_year: "2020",
        trade_in_color: "Gris",
        trade_in_mileage: "45000",
        trade_in_acquisition_ref: "ACT-PERM-001",
        trade_in_agreed_value: "400000",
        trade_in_currency: "DOP",
        trade_in_received_at: "2026-11-16"
      }),
      {
        saleCurrency: "DOP",
        customerId: CUSTOMER_ID,
        soldVehicleId: SOLD_VEHICLE_ID,
        today: "2026-11-16"
      }
    );

    expect(res.ok).toBe(true);
    if (!res.ok || !res.tradeIn) throw new Error("expected tradeIn");
    expect(res.tradeIn.owner_id).toBe(CUSTOMER_ID);
    expect(res.tradeIn.owner_authorization_ref).toBeNull();
    expect(res.tradeIn.new_vehicle?.vin).toBe("1HGCM82633A004352");
    expect(res.tradeIn.applied_amount).toBe(400_000);
  });

  it("requires owner authorization when owner differs from customer", () => {
    const missingAuth = parseSaleTradeInForm(
      makeForm({
        trade_in_mode: "existing",
        trade_in_vehicle_id: TRADE_VEHICLE_ID,
        trade_in_owner_id: OTHER_OWNER_ID,
        trade_in_acquisition_ref: "ACT-PERM-002",
        trade_in_agreed_value: "250000",
        trade_in_currency: "DOP",
        trade_in_received_at: "2026-11-16"
      }),
      {
        saleCurrency: "DOP",
        customerId: CUSTOMER_ID,
        soldVehicleId: SOLD_VEHICLE_ID,
        today: "2026-11-16",
        requireEnabled: true
      }
    );
    expect(missingAuth.ok).toBe(false);

    const withAuth = parseSaleTradeInForm(
      makeForm({
        trade_in_mode: "existing",
        trade_in_vehicle_id: TRADE_VEHICLE_ID,
        trade_in_owner_id: OTHER_OWNER_ID,
        trade_in_authorization_ref: "AUT-TIT-009",
        trade_in_acquisition_ref: "ACT-PERM-002",
        trade_in_agreed_value: "250000",
        trade_in_currency: "DOP",
        trade_in_received_at: "2026-11-16"
      }),
      {
        saleCurrency: "DOP",
        customerId: CUSTOMER_ID,
        soldVehicleId: SOLD_VEHICLE_ID,
        today: "2026-11-16",
        requireEnabled: true
      }
    );
    expect(withAuth.ok).toBe(true);
    if (!withAuth.ok || !withAuth.tradeIn) throw new Error("expected tradeIn");
    expect(withAuth.tradeIn.owner_authorization_ref).toBe("AUT-TIT-009");
  });

  it("rejects selecting the sold vehicle as its own trade-in or future reception date", () => {
    const sameVehicle = parseSaleTradeInForm(
      makeForm({
        trade_in_mode: "existing",
        trade_in_vehicle_id: SOLD_VEHICLE_ID,
        trade_in_acquisition_ref: "ACT-001",
        trade_in_agreed_value: "300000",
        trade_in_currency: "DOP",
        trade_in_received_at: "2026-11-16"
      }),
      {
        saleCurrency: "DOP",
        customerId: CUSTOMER_ID,
        soldVehicleId: SOLD_VEHICLE_ID,
        today: "2026-11-16",
        requireEnabled: true
      }
    );
    expect(sameVehicle.ok).toBe(false);

    const futureDate = parseSaleTradeInForm(
      makeForm({
        trade_in_mode: "existing",
        trade_in_vehicle_id: TRADE_VEHICLE_ID,
        trade_in_acquisition_ref: "ACT-001",
        trade_in_agreed_value: "300000",
        trade_in_currency: "DOP",
        trade_in_received_at: "2026-11-17"
      }),
      {
        saleCurrency: "DOP",
        customerId: CUSTOMER_ID,
        soldVehicleId: SOLD_VEHICLE_ID,
        today: "2026-11-16",
        requireEnabled: true
      }
    );
    expect(futureDate.ok).toBe(false);
  });
});

describe("buildInvoice607PaymentSplit", () => {
  it("records permuta + transferencia on cash trade-in and passes DGII 607 validation", () => {
    const payments = buildInvoice607PaymentSplit({
      total: 1_180_000,
      saleType: "cash",
      financedAmount: 0,
      tradeInAmount: 400_000,
      paymentMethod: "transferencia"
    });
    expect(payments).toEqual({
      efectivo: 0,
      transferencia: 780_000,
      tarjeta: 0,
      credito: 0,
      bonos: 0,
      permuta: 400_000,
      otras: 0
    });

    const invoice: Dgii607Invoice = {
      id: "inv-cash-trade",
      ncf: "B0100000010",
      issue_date: "2026-11-16",
      currency: "DOP",
      exchange_rate: 1,
      monto_facturado: 1_000_000,
      otros_impuestos: 0,
      itbis_facturado: 180_000,
      total: 1_180_000,
      customer_document: "999999992",
      customer_document_type: 1,
      payments
    };
    const txt = buildDgii607Text({ issuerDocument: "999999992", period: "202611", invoices: [invoice] });
    const fields = txt.text.trimEnd().split("\r\n")[1]!.split("|");
    expect(fields[17]).toBe("780000.00");
    expect(fields[19]).toBe("0.00");
    expect(fields[21]).toBe("400000.00");
  });

  it("records permuta + credito + cash down payment on financed trade-in", () => {
    const payments = buildInvoice607PaymentSplit({
      total: 1_180_000,
      saleType: "financed",
      financedAmount: 780_000,
      tradeInAmount: 300_000,
      paymentMethod: "efectivo"
    });
    expect(payments.efectivo).toBe(100_000);
    expect(payments.credito).toBe(780_000);
    expect(payments.permuta).toBe(300_000);
  });

  it("avoids double-counting monetary remainder into permuta when method is permuta", () => {
    const payments = buildInvoice607PaymentSplit({
      total: 1_180_000,
      saleType: "cash",
      financedAmount: 0,
      tradeInAmount: 400_000,
      paymentMethod: "permuta"
    });
    expect(payments.permuta).toBe(400_000);
    expect(payments.efectivo).toBe(780_000);
  });
});

describe("tradeInErrorMessage", () => {
  it("exposes expected Spanish business rule messages and hides unexpected errors", () => {
    expect(tradeInErrorMessage({ code: "23514", message: "Regla de negocio" })).toBe("Regla de negocio");
    expect(tradeInErrorMessage({ code: "42P01", message: "internal error" }, "Fallback")).toBe("Fallback");
  });
});
