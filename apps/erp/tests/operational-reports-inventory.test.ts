import { describe, expect, it } from "vitest";
import { fetchOwnInventoryReport } from "@/lib/operational-reports";

type Row = Record<string, unknown>;
type QueryCall = { table: string; method: string; args: unknown[] };
type QueryBuilder = {
  select: (columns: string) => QueryBuilder;
  eq: (column: string, value: unknown) => QueryBuilder;
  neq: (column: string, value: unknown) => QueryBuilder;
  in: (column: string, values: readonly unknown[]) => QueryBuilder;
  order: (column: string, options?: { ascending?: boolean }) => QueryBuilder;
  range: (from: number, to: number) => Promise<{ data: Row[]; error: null }>;
};

function mockClient(tables: Record<string, Row[]>) {
  const calls: QueryCall[] = [];
  return {
    calls,
    from(table: string): QueryBuilder {
      const filters: Array<(row: Row) => boolean> = [];
      const query: QueryBuilder = {
        select: (columns) => {
          calls.push({ table, method: "select", args: [columns] });
          return query;
        },
        eq: (column, value) => {
          calls.push({ table, method: "eq", args: [column, value] });
          filters.push((row) => row[column] === value);
          return query;
        },
        neq: (column, value) => {
          calls.push({ table, method: "neq", args: [column, value] });
          filters.push((row) => row[column] !== value);
          return query;
        },
        in: (column, values) => {
          calls.push({ table, method: "in", args: [column, values] });
          filters.push((row) => values.includes(row[column]));
          return query;
        },
        order: (column, options) => {
          calls.push({ table, method: "order", args: [column, options] });
          return query;
        },
        range: async (from, to) => ({
          data: (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row))).slice(from, to + 1),
          error: null
        })
      };
      return query;
    }
  };
}

describe("fetchOwnInventoryReport", () => {
  it("reads purchase fields server-side and returns only the requested dealer's vehicles", async () => {
    const authenticated = mockClient({ consignments: [], vehicle_cost_components: [] });
    const admin = mockClient({ vehicles: [
      {
        id: "vehicle-a",
        dealer_id: "dealer-a",
        vin: "VIN-A",
        stock_no: "A-1",
        make: "Toyota",
        model: "Corolla",
        source: "purchase",
        arrived_at: null,
        acquired_at: null,
        created_at: "2026-11-01T00:00:00.000Z",
        location: "Patio A",
        status: "available",
        purchase_currency: "USD",
        purchase_price: 10000,
        branch_id: null
      },
      {
        id: "vehicle-b",
        dealer_id: "dealer-b",
        vin: "VIN-B",
        stock_no: "B-1",
        make: "Honda",
        model: "Civic",
        source: "purchase",
        arrived_at: null,
        acquired_at: null,
        created_at: "2026-11-02T00:00:00.000Z",
        location: "Patio B",
        status: "available",
        purchase_currency: "DOP",
        purchase_price: 500000,
        branch_id: null
      },
      {
        id: "vehicle-consigned",
        dealer_id: "dealer-a",
        vin: "VIN-C",
        stock_no: "C-1",
        make: "Mazda",
        model: "CX-5",
        source: "consignment",
        arrived_at: null,
        acquired_at: null,
        created_at: "2026-11-03T00:00:00.000Z",
        location: "Patio A",
        status: "available",
        purchase_currency: "DOP",
        purchase_price: null,
        branch_id: null
      }
    ] });

    const rows = await fetchOwnInventoryReport(
      authenticated as unknown as Parameters<typeof fetchOwnInventoryReport>[0],
      admin as unknown as Parameters<typeof fetchOwnInventoryReport>[1],
      "dealer-a",
      {}
    );

    expect(rows.map((row) => row.id)).toEqual(["vehicle-a"]);
    expect(rows[0]).toMatchObject({ currency: "USD", reference_purchase_price: 10000 });
    expect(authenticated.calls.some((call) => call.table === "vehicles")).toBe(false);
    expect(admin.calls).toContainEqual({ table: "vehicles", method: "eq", args: ["dealer_id", "dealer-a"] });
    expect(admin.calls).toContainEqual({ table: "vehicles", method: "neq", args: ["source", "consignment"] });
    expect(admin.calls.some((call) => call.table === "vehicles" && call.method === "select" && String(call.args[0]).includes("purchase_price"))).toBe(true);
  });
});
