import { describe, expect, it } from "vitest";
import { buildCrmLeadHref, salePriceFromListPrice, saleTypeFromQuotePaymentForm, validateLeadQuoteHandoff, vehiclePriceBreakdown } from "../src/lib/lead-quote-handoff";
import { resolveSaleFeeOrigin } from "../src/lib/sale-fee-policy-draft";

const dealerId = "dealer-a";
const leadId = "lead-a";
const quoteId = "quote-a";

const validInput = {
  dealerId,
  leadId,
  quoteId,
  today: "2026-11-03",
  lead: { id: leadId, dealer_id: dealerId, archived_at: null },
  quote: {
    id: quoteId,
    dealer_id: dealerId,
    lead_id: leadId,
    vehicle_id: "vehicle-a",
    price: 850000,
    currency: "DOP",
    valid_until: "2026-11-17",
    status: "accepted"
  },
  vehicle: {
    id: "vehicle-a",
    dealer_id: dealerId,
    status: "available",
    list_price: 850000,
    list_currency: "DOP"
  }
};

describe("buildCrmLeadHref", () => {
  it("points to the lead screen in the CRM", () => {
    expect(buildCrmLeadHref("https://crm.example.test", "lead-1")).toBe("https://crm.example.test/leads/lead-1");
  });
});

describe("validateLeadQuoteHandoff", () => {
  it("accepts a current, unexpired accepted quote for the active dealer lead and vehicle", () => {
    expect(validateLeadQuoteHandoff(validInput)).toEqual({
      ok: true,
      vehicleId: "vehicle-a",
      listPrice: 850000,
      currency: "DOP"
    });
  });

  it("rejects lead, quote, or vehicle records from another dealer", () => {
    expect(validateLeadQuoteHandoff({ ...validInput, lead: { ...validInput.lead, dealer_id: "dealer-b" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, dealer_id: "dealer-b" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, vehicle: { ...validInput.vehicle, dealer_id: "dealer-b" } })).toMatchObject({ ok: false });
  });

  it("rejects a mismatched or archived lead, and a quote not accepted for that lead", () => {
    expect(validateLeadQuoteHandoff({ ...validInput, lead: { ...validInput.lead, archived_at: "2026-11-03T12:00:00Z" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, lead_id: "lead-b" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, status: "sent" } })).toMatchObject({ ok: false });
  });

  it("rejects a quote already converted into a sale or marked expired, with a specific message", () => {
    const converted = validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, status: "converted" } });
    expect(converted).toEqual({ ok: false, error: "La cotización ya se convirtió en una venta." });
    const expired = validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, status: "expired" } });
    expect(expired).toMatchObject({ ok: false });
    expect(expired.ok === false && expired.error).toContain("vencida");
    // Una cotización de otro prospecto no revela su estado.
    expect(validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, status: "converted", lead_id: "lead-b" } }))
      .toEqual({ ok: false, error: "La cotización no está aceptada, vigente o vinculada al prospecto." });
  });

  it("rejects an expired quote, unavailable vehicle, or changed price/currency", () => {
    expect(validateLeadQuoteHandoff({ ...validInput, quote: { ...validInput.quote, valid_until: "2026-11-02" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, vehicle: { ...validInput.vehicle, status: "reserved" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, vehicle: { ...validInput.vehicle, list_price: 900000 } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, vehicle: { ...validInput.vehicle, list_currency: "USD" } })).toMatchObject({ ok: false });
  });

  it("rejects submitted vehicle, list price, or currency values that differ from the accepted quote", () => {
    expect(validateLeadQuoteHandoff({ ...validInput, submitted: { vehicleId: "vehicle-b", listPrice: 850000, currency: "DOP" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, submitted: { vehicleId: "vehicle-a", listPrice: 840000, currency: "DOP" } })).toMatchObject({ ok: false });
    expect(validateLeadQuoteHandoff({ ...validInput, submitted: { vehicleId: "vehicle-a", listPrice: 850000, currency: "USD" } })).toMatchObject({ ok: false });
  });

  it("derives the ERP vehicle price from the accepted live list price and current taxes", () => {
    expect(salePriceFromListPrice(850000, "import", 25000)).toBe(825000);
    expect(salePriceFromListPrice(850000, "dealer_purchase", 25000)).toBe(850000);
    expect(salePriceFromListPrice(850000, "trade_in", 25000)).toBe(850000);
    expect(salePriceFromListPrice(10000, "import", 25000)).toBe(0);
  });

  it("uses the policy-resolved origin class rather than the source string for price decomposition", () => {
    expect(salePriceFromListPrice(850000, "trade_in", 25000, "imported")).toBe(825000);
    expect(salePriceFromListPrice(850000, "auction_copart", 25000, "local")).toBe(850000);
    expect(salePriceFromListPrice(850000, "custom_source", 25000, "dealer_purchase")).toBe(850000);
  });

  it("keeps the accepted CRM quote price while applying the policy class to the shared preview calculation", () => {
    const handoff = validateLeadQuoteHandoff(validInput);
    expect(handoff).toMatchObject({ ok: true, listPrice: 850000, currency: "DOP" });
    if (!handoff.ok) return;

    const policyOrigin = resolveSaleFeeOrigin("trade_in", {
      origin_rules: { trade_in: "local" }
    });
    expect(policyOrigin).toBe("local");
    expect(salePriceFromListPrice(handoff.listPrice, "trade_in", 25000, policyOrigin ?? undefined)).toBe(850000);
  });

  it("calculates invoice subtotal and ITBIS from the server-derived sale price", () => {
    expect(vehiclePriceBreakdown(825000)).toEqual({ subtotal: 699152.54, itbis: 125847.46 });
  });
});

describe("saleTypeFromQuotePaymentForm", () => {
  it("abre en contado cuando la cotización dice contado", () => {
    expect(saleTypeFromQuotePaymentForm("cash")).toBe("cash");
  });

  it("abre en financiamiento con financiamiento, sin dato o con un valor desconocido", () => {
    expect(saleTypeFromQuotePaymentForm("financing")).toBe("financed");
    expect(saleTypeFromQuotePaymentForm(null)).toBe("financed");
    expect(saleTypeFromQuotePaymentForm(undefined)).toBe("financed");
    expect(saleTypeFromQuotePaymentForm("otra")).toBe("financed");
  });
});
