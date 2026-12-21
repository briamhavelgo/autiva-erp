import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import { NextRequest } from "next/server";

const {
  getSessionMock,
  createSupabaseServerClientMock,
  createSupabaseAdminClientMock,
  fetchSalesReportMock,
  toSalesCsvMock,
  fetchOwnInventoryReportMock,
  toOwnInventoryCsvMock,
  fetchCostOfSalesReportMock,
  toCostOfSalesCsvMock,
  fetchVehicleHistoryReportMock,
  toVehicleHistoryCsvMock,
  fetchReceivablesAgingReportMock,
  toReceivablesAgingCsvMock
} = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  createSupabaseAdminClientMock: vi.fn(),
  fetchSalesReportMock: vi.fn(),
  toSalesCsvMock: vi.fn(),
  fetchOwnInventoryReportMock: vi.fn(),
  toOwnInventoryCsvMock: vi.fn(),
  fetchCostOfSalesReportMock: vi.fn(),
  toCostOfSalesCsvMock: vi.fn(),
  fetchVehicleHistoryReportMock: vi.fn(),
  toVehicleHistoryCsvMock: vi.fn(),
  fetchReceivablesAgingReportMock: vi.fn(),
  toReceivablesAgingCsvMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ getSession: getSessionMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: createSupabaseAdminClientMock }));
vi.mock("@/lib/operational-reports", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/operational-reports")>();
  return {
    ...actual,
    fetchSalesReport: fetchSalesReportMock,
    toSalesCsv: toSalesCsvMock,
    fetchOwnInventoryReport: fetchOwnInventoryReportMock,
    toOwnInventoryCsv: toOwnInventoryCsvMock,
    fetchCostOfSalesReport: fetchCostOfSalesReportMock,
    toCostOfSalesCsv: toCostOfSalesCsvMock,
    fetchVehicleHistoryReport: fetchVehicleHistoryReportMock,
    toVehicleHistoryCsv: toVehicleHistoryCsvMock,
    fetchReceivablesAgingReport: fetchReceivablesAgingReportMock,
    toReceivablesAgingCsv: toReceivablesAgingCsvMock
  };
});

import { GET } from "@/app/api/reports/[report]/route";

function request(report = "sales", query = "") {
  return GET(new NextRequest(`http://localhost/api/reports/${report}${query}`), {
    params: Promise.resolve({ report })
  });
}

describe("GET /api/reports/[report]", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createSupabaseServerClientMock.mockResolvedValue({});
    createSupabaseAdminClientMock.mockReturnValue({ admin: true });
    fetchSalesReportMock.mockResolvedValue([]);
    toSalesCsvMock.mockReturnValue("csv data");
    fetchOwnInventoryReportMock.mockResolvedValue([]);
    toOwnInventoryCsvMock.mockReturnValue("inventory csv");
    fetchCostOfSalesReportMock.mockResolvedValue([]);
    toCostOfSalesCsvMock.mockReturnValue("cost csv");
    fetchVehicleHistoryReportMock.mockResolvedValue([]);
    toVehicleHistoryCsvMock.mockReturnValue("history csv");
    fetchReceivablesAgingReportMock.mockResolvedValue([]);
    toReceivablesAgingCsvMock.mockReturnValue("aging csv");
  });

  it("requires an active dealer session", async () => {
    getSessionMock.mockResolvedValue(null);

    const response = await request();

    expect(response.status).toBe(401);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("checks the report's module permission before querying", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "service", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request();

    expect(response.status).toBe(403);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("uses a server-side cost client for inventory export, scoped to the active dealer", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "sales", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("inventory", "?dealerId=other-dealer&status=available");

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("inventory csv");
    expect(createSupabaseAdminClientMock).toHaveBeenCalledOnce();
    expect(fetchOwnInventoryReportMock).toHaveBeenCalledWith({}, { admin: true }, "dealer-id", { status: "available" });
  });

  it("does not create a privileged client for roles without inventory access", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "finance", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("inventory");

    expect(response.status).toBe(403);
    expect(createSupabaseAdminClientMock).not.toHaveBeenCalled();
    expect(fetchOwnInventoryReportMock).not.toHaveBeenCalled();
  });

  it("exports only the authorized dealer's rows with active filters", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "sales", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("sales", "?from=2026-11-01&to=2026-11-10&status=emitted&ncf=B01&customer=Alice");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(response.headers.get("Content-Disposition")).toContain('filename="ventas.csv"');
    expect(await response.text()).toBe("csv data");
    expect(fetchSalesReportMock).toHaveBeenCalledWith({}, "dealer-id", {
      from: "2026-11-01",
      to: "2026-11-10",
      status: "emitted",
      ncf: "B01",
      customer: "Alice"
    });
  });

  it("exports cost of sales only to finance readers with the active filters", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "finance", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("cost-of-sales", "?from=2026-11-01&to=2026-11-10&status=pending&vin=VIN-1");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain('filename="costo-de-ventas.csv"');
    expect(await response.text()).toBe("cost csv");
    expect(fetchCostOfSalesReportMock).toHaveBeenCalledWith({}, "dealer-id", {
      from: "2026-11-01",
      to: "2026-11-10",
      status: "pending",
      vin: "VIN-1"
    });
  });

  it("does not query a vehicle history without a VIN", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "finance", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("vehicle-history");

    expect(response.status).toBe(200);
    expect(await response.text()).toBe("history csv");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(fetchVehicleHistoryReportMock).not.toHaveBeenCalled();
    expect(toVehicleHistoryCsvMock).toHaveBeenCalledWith([]);
  });

  it("blocks vehicle history to sales readers because it contains financial data", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "sales", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("vehicle-history", "?vin=VIN-1");

    expect(response.status).toBe(403);
    expect(fetchVehicleHistoryReportMock).not.toHaveBeenCalled();
  });

  it("requires a customer to export a receivables statement", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "finance", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("receivables-statement");

    expect(response.status).toBe(400);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("exports receivables aging with the same customer, currency, and cutoff filters", async () => {
    getSessionMock.mockResolvedValue({
      profile: { role: "finance", is_active: true },
      dealer: { id: "dealer-id", status: "active" }
    });

    const response = await request("receivables-aging", "?asOf=2026-11-10&customerId=c0000000-0000-4000-8000-000000000001&currency=USD");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain('filename="antiguedad-saldos.csv"');
    expect(await response.text()).toBe("aging csv");
    expect(fetchReceivablesAgingReportMock).toHaveBeenCalledWith({}, "dealer-id", {
      asOf: "2026-11-10",
      customerId: "c0000000-0000-4000-8000-000000000001",
      currency: "USD"
    });
  });
});
