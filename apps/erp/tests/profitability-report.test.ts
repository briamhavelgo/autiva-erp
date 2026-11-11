import { describe, expect, it } from "vitest";
import { fetchProfitabilityReport } from "@/lib/profitability-report";

function query(result: unknown[], calls: Array<[string, unknown]>) {
  const builder = {
    select: () => builder,
    eq: (column: string, value: unknown) => {
      calls.push([column, value]);
      return builder;
    },
    ilike: () => builder,
    gte: (column: string, value: unknown) => {
      calls.push([column, value]);
      return builder;
    },
    lte: (column: string, value: unknown) => {
      calls.push([column, value]);
      return builder;
    },
    order: (column: string, options?: unknown) => {
      calls.push([`order:${column}`, options ?? null]);
      return builder;
    },
    limit: () => builder,
    in: (column: string, values: unknown) => {
      calls.push([column, values]);
      return builder;
    },
    then: (resolve: (value: { data: unknown[]; error: null }) => unknown) => Promise.resolve({ data: result, error: null }).then(resolve)
  };
  return builder;
}

describe("profitability report filters", () => {
  it("filtra vendedor en servidor antes de paginar y sin depender del cliente", async () => {
    const calls: Array<[string, unknown]> = [];
    const supabase = {
      from: (table: string) => {
        if (table === "profiles") return query([{ id: "profile-1" }], calls);
        if (table === "sale_orders") return query([{ id: "order-1" }], calls);
        if (table === "sale_profitability") return query([], calls);
        return query([], calls);
      }
    };

    await fetchProfitabilityReport(supabase as never, "dealer-1", { seller: "Ana" });

    expect(calls).toContainEqual(["salesperson_id", ["profile-1"]]);
    expect(calls).toContainEqual(["sale_order_id", ["order-1"]]);
  });

  it("aplica rango de fecha, estado y moneda en la consulta antes del límite", async () => {
    const calls: Array<[string, unknown]> = [];
    const supabase = {
      from: () => query([], calls)
    };

    await fetchProfitabilityReport(supabase as never, "dealer-1", {
      from: "2026-01-01",
      to: "2026-12-31",
      status: "validated",
      currency: "USD"
    });

    expect(calls).toContainEqual(["recognized_at", "2026-01-01"]);
    expect(calls).toContainEqual(["recognized_at", "2026-12-31"]);
    expect(calls).toContainEqual(["cost_status", "validated"]);
    expect(calls).toContainEqual(["sale_currency", "USD"]);
    expect(calls).toContainEqual(["order:recognized_at", { ascending: false }]);
    expect(calls).toContainEqual(["order:id", { ascending: true }]);
  });

  it("devuelve vacío si el vendedor no existe en el dealer", async () => {
    const calls: Array<[string, unknown]> = [];
    const supabase = {
      from: (table: string) => {
        if (table === "profiles") return query([], calls);
        return query([], calls);
      }
    };

    await expect(fetchProfitabilityReport(supabase as never, "dealer-1", { seller: "Nadie" })).resolves.toEqual([]);
  });
});
