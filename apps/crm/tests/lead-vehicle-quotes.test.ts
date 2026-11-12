import { describe, expect, it } from "vitest";
import { addCalendarDays, buildErpLeadHandoffHref, buildVehicleSnapshot, formatCommercialPrice, quoteFormSchema, quoteSnapshotSchema, santoDomingoDate } from "../src/lib/lead-vehicle-quotes";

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
    expect(schema.safeParse({ vehicle_id: vehicle.id, valid_until: "2026-11-03", conditions: "" }).success).toBe(true);
    expect(schema.safeParse({ vehicle_id: vehicle.id, valid_until: "2026-11-04", conditions: " sujeto a disponibilidad " }).success).toBe(true);
    expect(schema.safeParse({ vehicle_id: vehicle.id, valid_until: "2026-11-02", conditions: "" }).success).toBe(false);
    expect(schema.safeParse({ vehicle_id: vehicle.id, valid_until: "2026-02-30", conditions: "" }).success).toBe(false);
  });

  it("keeps quote dates and currencies explicit", () => {
    expect(santoDomingoDate(new Date("2026-11-04T03:30:00.000Z"))).toBe("2026-11-03");
    expect(addCalendarDays("2026-11-30", 14)).toBe("2026-12-14");
    expect(formatCommercialPrice(850000, "DOP")).toContain("850,000.00");
    expect(formatCommercialPrice(22000, "USD")).toContain("22,000.00");
  });

  it("builds an ERP handoff URL with only opaque lead and quote IDs", () => {
    const url = new URL(buildErpLeadHandoffHref("https://erp.example.test", "lead-123", "quote-456"));
    expect(url.pathname).toBe("/sales/new");
    expect([...url.searchParams.entries()]).toEqual([["lead_id", "lead-123"], ["quote_id", "quote-456"]]);
  });
});
