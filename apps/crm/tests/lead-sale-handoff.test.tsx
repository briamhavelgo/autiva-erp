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
          vehicle_snapshot: {
            stock_no: "STK-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic",
            year: 2021, color: null, mileage: 50000, engine: null, transmission: null,
            location: null, description: null, photos: []
          },
          price: 850000,
          currency: "DOP",
          conditions: null,
          valid_until: "2026-11-17",
          status: "accepted",
          created_at: "2026-11-03T16:00:00.000Z"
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
});
