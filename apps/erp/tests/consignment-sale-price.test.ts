import { describe, expect, it } from "vitest";
import { quoteListPrice } from "../src/lib/consignment-sale-price";
import { validateLeadQuoteHandoff } from "../src/lib/lead-quote-handoff";

const base = {
  dealerId: "dealer-a",
  leadId: "lead-a",
  quoteId: "quote-a",
  today: "2026-11-13",
  lead: { id: "lead-a", dealer_id: "dealer-a", archived_at: null },
  quote: {
    id: "quote-a",
    dealer_id: "dealer-a",
    lead_id: "lead-a",
    vehicle_id: "vehicle-a",
    price: 700000,
    currency: "DOP",
    valid_until: "2026-11-30",
    status: "accepted"
  }
};
const consigned = { id: "vehicle-a", dealer_id: "dealer-a", status: "consigned", list_price: 850000, list_currency: "DOP" };

describe("quoteListPrice", () => {
  it("leaves a non-consigned vehicle untouched", () => {
    const own = { ...consigned, status: "available" };
    expect(quoteListPrice(own, { list_price: 1, agreed_currency: "USD" })).toBe(own);
  });

  it("uses the price and currency agreed with the owner for a consigned unit", () => {
    expect(quoteListPrice(consigned, { list_price: 700000, agreed_currency: "DOP" })).toMatchObject({ list_price: 700000, list_currency: "DOP" });
  });

  it("has no valid price when the consigned unit has no active or priced consignment", () => {
    expect(quoteListPrice(consigned, null).list_price).toBeNull();
    expect(quoteListPrice(consigned, { list_price: null, agreed_currency: "DOP" }).list_price).toBeNull();
  });
});

describe("lead quote handoff for a consigned unit", () => {
  it("accepts a quote at the consignment price", () => {
    const vehicle = quoteListPrice(consigned, { list_price: 700000, agreed_currency: "DOP" });
    expect(validateLeadQuoteHandoff({ ...base, vehicle })).toMatchObject({ ok: true, listPrice: 700000 });
  });

  it("rejects a quote made at the vehicle list price instead of the agreed one", () => {
    const vehicle = quoteListPrice(consigned, { list_price: 650000, agreed_currency: "DOP" });
    expect(validateLeadQuoteHandoff({ ...base, vehicle })).toMatchObject({ ok: false });
  });

  it("rejects a consigned unit with no agreed price", () => {
    expect(validateLeadQuoteHandoff({ ...base, vehicle: quoteListPrice(consigned, null) })).toMatchObject({ ok: false });
  });

  it("still rejects statuses that are not offered to the CRM", () => {
    const vehicle = { ...quoteListPrice(consigned, { list_price: 700000, agreed_currency: "DOP" }), status: "sold" };
    expect(validateLeadQuoteHandoff({ ...base, vehicle })).toMatchObject({ ok: false });
  });
});
