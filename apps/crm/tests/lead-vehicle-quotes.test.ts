import { describe, expect, it } from "vitest";
import { addCalendarDays, buildErpLeadHandoffHref, buildErpSaleHref, buildVehicleSnapshot, effectiveQuoteStatus, estimatedQuoteTotal, formatCommercialPrice, parseQuoteCharges, quoteFormSchema, quoteSnapshotSchema, santoDomingoDate, sumQuoteCharges } from "../src/lib/lead-vehicle-quotes";

const vehicle = {
  id: "f5111111-1111-4111-8111-111111111301",
  dealer_id: "f5111111-1111-4111-8111-111111111111",
  stock_no: "QA-001",
  vin: "QUOTEAVIN000000001",
  make: "Honda",
  model: "Civic",
  year: 2021,
  color: "Azul",
  mileage: 50000,
  engine: "2.0L",
  transmission: "Automática",
  list_price: 850000,
  list_currency: "DOP" as const,
  is_consigned: false,
  location: "Santo Domingo",
  description: "Sedán compacto",
  photos: ["https://example.test/civic.jpg"]
};

describe("CRM vehicle quote snapshot", () => {
  it("copies only customer-facing vehicle details, never inventory costs", () => {
    const snapshot = buildVehicleSnapshot(vehicle);
    expect(snapshot).toEqual({
      stock_no: "QA-001",
      vin: "QUOTEAVIN000000001",
      make: "Honda",
      model: "Civic",
      year: 2021,
      color: "Azul",
      mileage: 50000,
      engine: "2.0L",
      transmission: "Automática",
      location: "Santo Domingo",
      description: "Sedán compacto",
      photos: ["https://example.test/civic.jpg"]
    });
    expect(snapshot).not.toHaveProperty("purchase_price");
    expect(snapshot).not.toHaveProperty("cif_usd");
    expect(quoteSnapshotSchema.safeParse(snapshot).success).toBe(true);
    expect(quoteSnapshotSchema.safeParse({ ...snapshot, purchase_price: 400000 }).success).toBe(false);
  });

  it("accepts today or a future validity date in Santo Domingo, not a past or impossible date", () => {
    const schema = quoteFormSchema("2026-11-03");
    const base = { vehicle_id: vehicle.id, payment_form: "cash" };
    expect(schema.safeParse({ ...base, valid_until: "2026-11-03", conditions: "" }).success).toBe(true);
    expect(schema.safeParse({ ...base, valid_until: "2026-11-04", conditions: " sujeto a disponibilidad " }).success).toBe(true);
    expect(schema.safeParse({ ...base, valid_until: "2026-11-02", conditions: "" }).success).toBe(false);
    expect(schema.safeParse({ ...base, valid_until: "2026-02-30", conditions: "" }).success).toBe(false);
  });

  it("requires a known payment form and validates the estimated charges", () => {
    const schema = quoteFormSchema("2026-11-03");
    const base = { vehicle_id: vehicle.id, valid_until: "2026-11-04", payment_form: "financing" };
    expect(schema.safeParse({ vehicle_id: vehicle.id, valid_until: "2026-11-04" }).success).toBe(false);
    expect(schema.safeParse({ ...base, payment_form: "barter" }).success).toBe(false);

    const ok = schema.safeParse({ ...base, payment_details: "Inicial 20 %", charges: JSON.stringify([{ concept: " Placa ", amount: 3500.5, currency: "DOP" }]) });
    expect(ok.success && ok.data.charges).toEqual([{ concept: "Placa", amount: 3500.5, currency: "DOP" }]);
    expect(schema.safeParse({ ...base, charges: "" }).success).toBe(true);
    expect(schema.safeParse({ ...base, charges: "no es json" }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify([{ concept: "Placa", amount: -1, currency: "DOP" }]) }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify([{ concept: "Placa", amount: 1.234, currency: "DOP" }]) }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify([{ concept: "Placa", amount: null, currency: "DOP" }]) }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify([{ concept: "", amount: 1, currency: "DOP" }]) }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify([{ concept: "Placa", amount: 1, currency: "EUR" }]) }).success).toBe(false);
    expect(schema.safeParse({ ...base, charges: JSON.stringify(Array.from({ length: 13 }, (_, i) => ({ concept: `Cargo ${i}`, amount: 1, currency: "DOP" }))) }).success).toBe(false);
  });

  it("sums charges per currency and only adds them to the price in the quote currency", () => {
    const dop = parseQuoteCharges([{ concept: "Placa", amount: 3500.1, currency: "DOP" }, { concept: "Marbete", amount: 1200.2, currency: "DOP" }]);
    expect(sumQuoteCharges(dop)).toEqual([{ currency: "DOP", total: 4700.3 }]);
    expect(estimatedQuoteTotal(850000, "DOP", dop)).toBe(854700.3);
    const mixed = parseQuoteCharges([{ concept: "Placa", amount: 3500, currency: "DOP" }, { concept: "Seguro", amount: 100, currency: "USD" }]);
    expect(sumQuoteCharges(mixed)).toEqual([{ currency: "DOP", total: 3500 }, { currency: "USD", total: 100 }]);
    expect(estimatedQuoteTotal(22000, "USD", mixed)).toBeNull();
    expect(estimatedQuoteTotal(850000, "DOP", [])).toBeNull();
    expect(parseQuoteCharges([{ concept: "Placa", amount: "mucho", currency: "DOP" }])).toEqual([]);
    expect(parseQuoteCharges(null)).toEqual([]);
  });

  it("keeps quote dates and currencies explicit", () => {
    expect(santoDomingoDate(new Date("2026-11-04T03:30:00.000Z"))).toBe("2026-11-03");
    expect(addCalendarDays("2026-11-30", 14)).toBe("2026-12-14");
    expect(formatCommercialPrice(850000, "DOP")).toContain("850,000.00");
    expect(formatCommercialPrice(22000, "USD")).toContain("22,000.00");
  });

  it("shows an open quote past its validity as expired, and leaves closed states alone", () => {
    expect(effectiveQuoteStatus("sent", "2026-11-02", "2026-11-03")).toBe("expired");
    expect(effectiveQuoteStatus("accepted", "2026-11-02", "2026-11-03")).toBe("expired");
    expect(effectiveQuoteStatus("sent", "2026-11-03", "2026-11-03")).toBe("sent");
    expect(effectiveQuoteStatus("converted", "2026-11-02", "2026-11-03")).toBe("converted");
    expect(effectiveQuoteStatus("rejected", "2026-11-02", "2026-11-03")).toBe("rejected");
  });

  it("links a quote to the ERP sale it originated", () => {
    expect(buildErpSaleHref("https://erp.example.test", "order-1")).toBe("https://erp.example.test/sales/order-1");
  });

  it("builds an ERP handoff URL with only opaque lead and quote IDs", () => {
    const url = new URL(buildErpLeadHandoffHref("https://erp.example.test", "lead-123", "quote-456"));
    expect(url.pathname).toBe("/sales/new");
    expect([...url.searchParams.entries()]).toEqual([["lead_id", "lead-123"], ["quote_id", "quote-456"]]);
  });
});
