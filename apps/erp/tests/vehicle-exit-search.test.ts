import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  role: "sales",
  calls: [] as Array<{ table: string; method: string; args: unknown[] }>,
  results: {} as Record<string, { data: unknown; error: { message: string } | null }>
}));

function table(name: string) {
  const chain: Record<string, unknown> = new Proxy({}, {
    get(_target, method: string) {
      if (method === "then") {
        return (resolve: (value: unknown) => unknown) => resolve(mocks.results[name] ?? { data: [], error: null });
      }
      return (...args: unknown[]) => {
        mocks.calls.push({ table: name, method, args });
        return chain;
      };
    }
  });
  return chain;
}

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({
  requireActiveDealer: async () => ({ profile: { role: mocks.role, dealer_id: "d1" } })
}));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: async () => ({ from: table }) }));

import { GET } from "@/app/api/conduces/vehicles/route";
import { VEHICLE_SEARCH_LIMIT, cleanVehicleSearch, exitVehicleLabel, toExitVehicleOptions } from "@/lib/vehicle-exit-search";
import { EXIT_BLOCKED_STATUSES } from "@/lib/vehicle-exits";

const vehicle = (id: string, stock: string, vin: string, year: number | null = 2021) =>
  ({ id, stock_no: stock, vin, make: "Toyota", model: "Corolla", year, status: "available" });

describe("búsqueda de vehículos del conduce", () => {
  it("limpia el texto para el filtro y lo acorta", () => {
    expect(cleanVehicleSearch("  KNDPM,36(AC)%  ")).toBe("KNDPM36AC");
    expect(cleanVehicleSearch("x".repeat(100))).toHaveLength(60);
    expect(cleanVehicleSearch(",,,")).toBeNull();
    expect(cleanVehicleSearch(null)).toBeNull();
  });

  it("arma la etiqueta y marca los que ya están fuera", () => {
    expect(exitVehicleLabel(vehicle("a", "STK-1", "V1"))).toBe("STK-1 · Toyota Corolla 2021");
    expect(exitVehicleLabel(vehicle("a", "STK-1", "V1", null))).toBe("STK-1 · Toyota Corolla");
    const options = toExitVehicleOptions([vehicle("a", "STK-1", "V1"), vehicle("b", "STK-2", "V2")], new Set(["b"]));
    expect(options.map((option) => [option.id, option.busy, option.vin])).toEqual([["a", false, "V1"], ["b", true, "V2"]]);
  });
});

describe("GET /api/conduces/vehicles", () => {
  beforeEach(() => {
    mocks.role = "sales";
    mocks.calls.length = 0;
    mocks.results = {
      vehicles: { data: [vehicle("a", "STK-1", "KNDPM36AC2M7916334"), vehicle("b", "STK-2", "OTRO0000000000001")], error: null },
      vehicle_exits: { data: [{ vehicle_id: "b" }], error: null }
    };
  });

  const call = (q?: string) => GET(new Request(`http://localhost/api/conduces/vehicles${q === undefined ? "" : `?q=${encodeURIComponent(q)}`}`));

  it("busca por stock, VIN, marca y modelo en el dealer, sin vehículos que no pueden salir, con el límite de resultados", async () => {
    const response = await call("KNDPM36");
    expect(response.status).toBe(200);
    const body = await response.json() as { vehicles: Array<{ id: string; busy: boolean }> };
    expect(body.vehicles.map((item) => [item.id, item.busy])).toEqual([["a", false], ["b", true]]);
    const vehiclesCalls = mocks.calls.filter((entry) => entry.table === "vehicles");
    expect(vehiclesCalls).toContainEqual({ table: "vehicles", method: "eq", args: ["dealer_id", "d1"] });
    expect(vehiclesCalls).toContainEqual({ table: "vehicles", method: "not", args: ["status", "in", `(${EXIT_BLOCKED_STATUSES.join(",")})`] });
    expect(vehiclesCalls).toContainEqual({ table: "vehicles", method: "limit", args: [VEHICLE_SEARCH_LIMIT] });
    const or = vehiclesCalls.find((entry) => entry.method === "or")?.args[0] as string;
    expect(or).toContain("vin.ilike.%KNDPM36%");
    expect(or).toContain("stock_no.ilike.%KNDPM36%");
  });

  it("sin texto devuelve los primeros vehículos sin filtrar por texto", async () => {
    await call();
    expect(mocks.calls.some((entry) => entry.table === "vehicles" && entry.method === "or")).toBe(false);
  });

  it("consulta las salidas abiertas solo de los vehículos encontrados y del dealer", async () => {
    await call("x");
    const exitCalls = mocks.calls.filter((entry) => entry.table === "vehicle_exits");
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "in", args: ["vehicle_id", ["a", "b"]] });
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "eq", args: ["dealer_id", "d1"] });
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "is", args: ["returned_at", null] });
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "is", args: ["voided_at", null] });
  });

  it("no consulta salidas si no hay vehículos", async () => {
    mocks.results.vehicles = { data: [], error: null };
    const response = await call("nada");
    expect((await response.json() as { vehicles: unknown[] }).vehicles).toEqual([]);
    expect(mocks.calls.some((entry) => entry.table === "vehicle_exits")).toBe(false);
  });

  it("solo puede buscar quien puede registrar conduces", async () => {
    mocks.role = "viewer";
    const response = await call("x");
    expect(response.status).toBe(403);
    expect(mocks.calls).toHaveLength(0);
  });

  it("responde con error si falla la consulta", async () => {
    mocks.results.vehicles = { data: null, error: { message: "boom" } };
    const response = await call("x");
    expect(response.status).toBe(500);
  });
});
