import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, fromMock, dealerFilters } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  fromMock: vi.fn(),
  dealerFilters: [] as Array<[string, string]>
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: fromMock }) }));

import { GET } from "../src/app/api/quotes/[id]/pdf/route";

const dealerId = "dealer-123";
const quoteId = "12345678-1234-4234-8234-123456789012";

describe("GET quote PDF", () => {
  beforeEach(() => {
    dealerFilters.length = 0;
    requireActiveDealerMock.mockResolvedValue({
      profile: { dealer_id: dealerId, role: "sales" },
      dealer: { plan: "pro", name: "Autiva Demo" }
    });
    fromMock.mockImplementation((table: string) => {
      const rows: Record<string, unknown> = {
        dealers: { name: "Autiva Demo", legal_name: "Autiva Demo SRL", rnc: "131000001", address: "Av. Principal 1, Santo Domingo", phone: "809-555-0100", email: "ventas@autiva.test" },
        profiles: { full_name: "Vendedor de prueba" },
        leads: { id: "lead-123", name: "Cliente de prueba", phone: "809-555-0199", email: "cliente@example.test" }
      };
      const data = table === "lead_vehicle_quotes" ? {
        id: quoteId,
        dealer_id: dealerId,
        lead_id: "lead-123",
        vehicle_snapshot: {
          stock_no: "STK-001", vin: "QUOTEAVIN000000001", make: "Honda", model: "Civic",
          year: 2021, color: "Azul", mileage: 50000, engine: "2.0L", transmission: "Automática",
          location: "Santo Domingo", description: "Sedán compacto", photos: []
        },
        price: 850000,
        currency: "DOP",
        conditions: "Sujeto a disponibilidad",
        valid_until: "2026-11-17",
        created_at: "2026-11-03T16:00:00.000Z",
        charges: [{ concept: "Placa", amount: 3500, currency: "DOP" }],
        payment_form: "cash",
        payment_details: null,
        created_by: "seller-123",
        quote_no: "COT-2026-0001"
      } : rows[table];
      const query: { eq: (column: string, value: string) => typeof query; maybeSingle: () => Promise<unknown> } = {
        eq(column, value) {
          if (column === "dealer_id") dealerFilters.push([table, value]);
          return query;
        },
        async maybeSingle() { return { data, error: null }; }
      };
      return { select: () => query };
    });
  });

  it("returns a PDF attachment scoped to the active dealer", async () => {
    const response = await GET(new Request("https://crm.example.test/api/quotes/quote/pdf"), {
      params: Promise.resolve({ id: quoteId })
    });
    const pdf = new Uint8Array(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toContain("COTIZACION_STK-001_12345678.pdf");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(new TextDecoder().decode(pdf.slice(0, 4))).toBe("%PDF");
    expect(pdf.byteLength).toBeGreaterThan(1000);
    expect(dealerFilters).toEqual([["lead_vehicle_quotes", dealerId], ["leads", dealerId], ["profiles", dealerId]]);
    expect(fromMock.mock.calls.map(([table]) => table)).toEqual(["lead_vehicle_quotes", "leads", "dealers", "profiles"]);
  });
});
