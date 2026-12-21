import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActiveDealer: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  invoices: [] as Array<{ id: string; ncf: string; issue_date: string; cancellation_type: number | null }>
}));

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer, logAudit: vi.fn() }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  decryptPii: () => "999999992"
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { GET } from "@/app/api/ncf/export608/route";

function fakeClient() {
  return {
    from(table: string) {
      const query: Record<string, unknown> = {};
      for (const name of ["select", "eq", "gte", "lt", "order"]) query[name] = () => query;
      query.maybeSingle = async () => ({ data: table === "dealers" ? { issuer_document: "999999992" } : null, error: null });
      query.range = async (from: number, to: number) => ({
        data: table === "invoices" ? mocks.invoices.slice(from, to + 1) : [],
        error: null
      });
      return query;
    }
  };
}

function request(query: string) {
  return { nextUrl: new URL(`http://localhost/api/ncf/export608?${query}`) } as unknown as Parameters<typeof GET>[0];
}

describe("608: vista previa con motivo de anulación", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireActiveDealer.mockResolvedValue({
      dealer: { id: "dealer-a" },
      profile: { id: "user-1", role: "owner", dealer_id: "dealer-a" }
    });
    mocks.createSupabaseServerClient.mockResolvedValue(fakeClient());
    mocks.invoices = [
      { id: "inv-1", ncf: "B0100000001", issue_date: "2026-09-20", cancellation_type: 4 },
      { id: "inv-2", ncf: "E310000000001", issue_date: "2026-09-21", cancellation_type: 4 }
    ];
  });

  it("devuelve los comprobantes anulados del reporte con su fecha y motivo (sin los e-CF excluidos)", async () => {
    const response = await GET(request("period=202609&preview=1"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ready).toBe(true);
    expect(body.cancellations).toEqual([
      { ncf: "B0100000001", issue_date: "2026-09-20", cancellation_type: 4 }
    ]);
  });
});
