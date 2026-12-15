import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("../src/app/(app)/leads/actions", () => ({
  createLeadVehicleQuoteAction: vi.fn(),
  updateLeadVehicleQuoteStatusAction: vi.fn()
}));

import { LeadVehicleQuotes } from "../src/components/lead-vehicle-quotes";

describe("accepted quote ERP handoff", () => {
  it("shows an ERP link carrying only the lead and quote IDs after acceptance", () => {
    const html = renderToStaticMarkup(
      <LeadVehicleQuotes
        leadId="lead-123"
        vehicles={[]}
        quotes={[{
          id: "quote-456",
          quote_no: "COT-2026-0001",
          vehicle_snapshot: {
            stock_no: "STK-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic",
            year: 2021, color: null, mileage: 50000, engine: null, transmission: null,
            location: null, description: null, photos: []
          },
          price: 850000,
          currency: "DOP",
          conditions: null,
          valid_until: "2099-12-31",
          status: "accepted",
          created_at: "2026-11-03T16:00:00.000Z",
          charges: [],
          payment_form: null,
          payment_details: null
        }]}
        allowActions={false}
        defaultValidUntil="2026-11-17"
      />
    );

    expect(html).toContain("Continuar venta en ERP");
    expect(html).toContain("/sales/new?lead_id=lead-123&amp;quote_id=quote-456");
    expect(html).not.toContain("850000");
    expect(html).not.toContain("QUOTEAVIN000000001");
  });

  it("links a converted quote to its sale and no longer offers the handoff", () => {
    const html = renderToStaticMarkup(
      <LeadVehicleQuotes
        leadId="lead-123"
        vehicles={[]}
        quotes={[{
          id: "quote-456",
          quote_no: "COT-2026-0001",
          vehicle_snapshot: {
            stock_no: "STK-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic",
            year: 2021, color: null, mileage: 50000, engine: null, transmission: null,
            location: null, description: null, photos: []
          },
          price: 850000,
          currency: "DOP",
          conditions: null,
          valid_until: "2099-12-31",
          status: "accepted",
          created_at: "2026-11-03T16:00:00.000Z",
          charges: [],
          payment_form: null,
          payment_details: null
        }]}
        saleOrders={[{ id: "order-1", order_no: "OV-0001", lead_quote_id: "quote-456" }]}
        allowActions={false}
        defaultValidUntil="2026-11-17"
      />
    );

    expect(html).toContain("Ver venta OV-0001");
    expect(html).toContain("/sales/order-1");
    expect(html).not.toContain("Continuar venta en ERP");
  });

  it("labels converted and expired quotes and offers no handoff for them", () => {
    const base = {
      vehicle_snapshot: {
        stock_no: "STK-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic",
        year: 2021, color: null, mileage: 50000, engine: null, transmission: null,
        location: null, description: null, photos: []
      },
      price: 850000,
      currency: "DOP" as const,
      conditions: null,
      created_at: "2026-11-03T16:00:00.000Z",
      charges: [],
      payment_form: null,
      payment_details: null
    };
    const html = renderToStaticMarkup(
      <LeadVehicleQuotes
        leadId="lead-123"
        vehicles={[]}
        quotes={[
          { ...base, id: "q-converted", quote_no: "COT-2026-0001", valid_until: "2099-12-31", status: "converted" },
          { ...base, id: "q-expired", quote_no: "COT-2026-0002", valid_until: "2000-01-01", status: "accepted" }
        ]}
        allowActions
        defaultValidUntil="2099-12-31"
      />
    );

    expect(html).toContain("Convertida a venta");
    expect(html).toContain("Vencida");
    expect(html).not.toContain("Continuar venta en ERP");
    expect(html).not.toContain("Marcar enviada");
  });

  it("lists the estimated charges and the payment form of each quote", () => {
    const html = renderToStaticMarkup(
      <LeadVehicleQuotes
        leadId="lead-123"
        vehicles={[]}
        quotes={[{
          id: "quote-789",
          quote_no: "COT-2026-0002",
          vehicle_snapshot: {
            stock_no: "STK-002", vin: "QUOTEAVIN000000002", make: "Toyota", model: "Camry",
            year: 2022, color: null, mileage: 30000, engine: null, transmission: null,
            location: null, description: null, photos: []
          },
          price: 850000,
          currency: "DOP",
          conditions: null,
          valid_until: "2099-12-31",
          status: "sent",
          created_at: "2026-11-03T16:00:00.000Z",
          charges: [{ concept: "Placa", amount: 3500, currency: "DOP" }, { concept: "Marbete", amount: 1500, currency: "DOP" }],
          payment_form: "financing",
          payment_details: "Inicial de 20 %"
        }]}
        allowActions={false}
        defaultValidUntil="2026-11-17"
      />
    );

    expect(html).toContain("COT-2026-0002");
    expect(html).toContain("Cargos estimados");
    expect(html).toContain("Placa");
    expect(html).toContain("Precio más cargos estimados");
    expect(html).toContain("Financiamiento");
    expect(html).toContain("Inicial de 20 %");
  });
});
