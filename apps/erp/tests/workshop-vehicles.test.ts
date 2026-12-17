import { describe, expect, it } from "vitest";
import {
  DEFAULT_WORKSHOP_VEHICLE_FILTERS,
  NO_CONDUCE_WORKSHOP_LABEL,
  buildWorkshopVehicleRows,
  filterWorkshopVehicleRows,
  hasActiveWorkshopFilters,
  workshopVehicleKpis,
  type WorkshopExitInput,
  type WorkshopOrderInput,
  type WorkshopVehicleFilters
} from "@/lib/workshop-vehicles";

const NOW = new Date("2026-12-16T16:00:00Z");

const vehicles = new Map([
  ["v1", { stock_no: "A-0001", make: "Toyota", model: "Corolla", year: 2021, vin: "VIN000000000001" }],
  ["v2", { stock_no: "A-0002", make: "Honda", model: "Civic", year: 2020, vin: "VIN000000000002" }],
  ["v3", { stock_no: "A-0003", make: "Kia", model: "Rio", year: null, vin: "VIN000000000003" }],
  ["v4", { stock_no: "A-0004", make: "Nissan", model: "Sentra", year: 2019, vin: null }]
]);
const workshops = new Map([
  ["w-ext", { name: "Taller El Rápido", kind: "external" }],
  ["w-own", { name: "Taller propio", kind: "own" }]
]);

function exit(over: Partial<WorkshopExitInput> & Pick<WorkshopExitInput, "id" | "vehicle_id">): WorkshopExitInput {
  return {
    conduce_no: `CD-2026-${over.id}`,
    reason: "workshop",
    workshop_id: null,
    to_location: null,
    out_at: "2026-12-14T14:00:00Z",
    expected_return_at: null,
    returned_at: null,
    odometer_out: null,
    ...over
  };
}

function order(over: Partial<WorkshopOrderInput> & Pick<WorkshopOrderInput, "id" | "vehicle_id">): WorkshopOrderInput {
  return { ro_no: `RO-${over.id}`, status: "in_progress", entered_at: "2026-12-14T14:00:00Z", promise_date: null, ...over };
}

function build(exits: WorkshopExitInput[], orders: WorkshopOrderInput[] = [], mechanics = new Map<string, { id: string; name: string }[]>()) {
  return buildWorkshopVehicleRows({ exits, orders, vehicles, workshops, mechanicsByOrder: mechanics, now: NOW });
}

describe("buildWorkshopVehicleRows", () => {
  it("usa el taller del catálogo y, sin él, el destino de texto libre", () => {
    const rows = build([
      exit({ id: "1", vehicle_id: "v1", workshop_id: "w-ext", to_location: "Taller El Rápido" }),
      exit({ id: "2", vehicle_id: "v2", to_location: "Pintura Don Luis" }),
      exit({ id: "3", vehicle_id: "v3" })
    ]);
    const byId = Object.fromEntries(rows.map((r) => [r.exit_id, r]));
    expect(byId["1"]).toMatchObject({ workshop_name: "Taller El Rápido", workshop_kind: "external", in_catalog: true, workshop_id: "w-ext" });
    expect(byId["2"]).toMatchObject({ workshop_name: "Pintura Don Luis", in_catalog: false, workshop_id: null });
    expect(byId["3"].workshop_name).toBe("Sin destino indicado");
  });

  it("cuenta los días adentro desde la salida y, si ya regresó, hasta el regreso", () => {
    const rows = build([
      exit({ id: "1", vehicle_id: "v1", out_at: "2026-12-11T16:00:00Z" }),
      exit({ id: "2", vehicle_id: "v2", out_at: "2026-12-01T16:00:00Z", returned_at: "2026-12-04T16:00:00Z" })
    ]);
    expect(rows.find((r) => r.exit_id === "1")?.days).toBe(5);
    expect(rows.find((r) => r.exit_id === "2")?.days).toBe(3);
  });

  it("marca atrasado si la fecha esperada ya pasó y regresó si tiene fecha de regreso", () => {
    const rows = build([
      exit({ id: "1", vehicle_id: "v1", expected_return_at: "2026-12-15T12:00:00Z" }),
      exit({ id: "2", vehicle_id: "v2", expected_return_at: "2026-12-20T12:00:00Z" }),
      exit({ id: "3", vehicle_id: "v3", expected_return_at: "2026-12-01T12:00:00Z", returned_at: "2026-12-02T12:00:00Z" })
    ]);
    const state = Object.fromEntries(rows.map((r) => [r.exit_id, r.state]));
    expect(state).toEqual({ "1": "overdue", "2": "inside", "3": "returned" });
  });

  it("junta en una sola fila el conduce abierto y la orden abierta del mismo vehículo", () => {
    const mechanics = new Map([["o1", [{ id: "m1", name: "Luis Mecánico" }]]]);
    const rows = build(
      [exit({ id: "1", vehicle_id: "v1", workshop_id: "w-own" })],
      [order({ id: "o1", vehicle_id: "v1", status: "ready" })],
      mechanics
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ conduce_no: "CD-2026-1", ro_no: "RO-o1", order_status: "ready", mechanic_names: ["Luis Mecánico"] });
  });

  it("cuenta una sola vez al mecánico asignado dos veces a la misma orden", () => {
    const luis = { id: "m1", name: "Luis Mecánico" };
    const rows = build([], [order({ id: "o1", vehicle_id: "v1" })], new Map([["o1", [luis, luis]]]));
    expect(rows[0]?.mechanic_names).toEqual(["Luis Mecánico"]);
    expect(rows[0]?.mechanic_ids).toEqual(["m1"]);
  });

  it("agrega el vehículo con orden abierta y sin conduce como taller interno sin conduce", () => {
    const rows = build([], [order({ id: "o9", vehicle_id: "v4", promise_date: "2026-12-10" })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ exit_id: null, workshop_name: NO_CONDUCE_WORKSHOP_LABEL, state: "overdue" });
  });

  it("ignora las órdenes entregadas o canceladas y no ata una orden abierta a un conduce ya devuelto", () => {
    const rows = build(
      [exit({ id: "1", vehicle_id: "v1", returned_at: "2026-12-15T12:00:00Z" })],
      [order({ id: "o1", vehicle_id: "v1", status: "delivered" }), order({ id: "o2", vehicle_id: "v2", status: "cancelled" })]
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.order_id).toBeNull();
  });

  it("ordena primero los que siguen adentro, de más a menos días", () => {
    const rows = build([
      exit({ id: "1", vehicle_id: "v1", out_at: "2026-12-15T16:00:00Z" }),
      exit({ id: "2", vehicle_id: "v2", out_at: "2026-12-01T16:00:00Z" }),
      exit({ id: "3", vehicle_id: "v3", out_at: "2026-11-01T16:00:00Z", returned_at: "2026-11-20T16:00:00Z" })
    ]);
    expect(rows.map((r) => r.exit_id)).toEqual(["2", "1", "3"]);
  });
});

describe("filterWorkshopVehicleRows", () => {
  const mechanics = new Map([["o1", [{ id: "m1", name: "Luis" }]]]);
  const rows = build(
    [
      exit({ id: "1", vehicle_id: "v1", workshop_id: "w-ext", out_at: "2026-12-10T14:00:00Z", expected_return_at: "2026-12-12T12:00:00Z" }),
      exit({ id: "2", vehicle_id: "v2", workshop_id: "w-own", reason: "paint", out_at: "2026-12-15T14:00:00Z" }),
      exit({ id: "3", vehicle_id: "v3", to_location: "Otro taller", out_at: "2026-12-14T14:00:00Z" }),
      exit({ id: "4", vehicle_id: "v4", workshop_id: "w-ext", out_at: "2026-11-01T14:00:00Z", returned_at: "2026-11-05T14:00:00Z" })
    ],
    [order({ id: "o1", vehicle_id: "v2", status: "ready" }), order({ id: "o7", vehicle_id: "v1", status: "cancelled" })],
    mechanics
  );
  const ids = (filters: Partial<WorkshopVehicleFilters>) =>
    filterWorkshopVehicleRows(rows, { ...DEFAULT_WORKSHOP_VEHICLE_FILTERS, ...filters }).map((r) => r.exit_id).sort();

  it("por defecto muestra solo los que están adentro", () => {
    expect(ids({})).toEqual(["1", "2", "3"]);
  });

  it("filtra por estado", () => {
    expect(ids({ state: "overdue" })).toEqual(["1"]);
    expect(ids({ state: "returned" })).toEqual(["4"]);
    expect(ids({ state: "all" })).toEqual(["1", "2", "3", "4"]);
  });

  it("filtra por taller, por taller fuera del catálogo y por tipo", () => {
    expect(ids({ state: "all", workshop: "w-ext" })).toEqual(["1", "4"]);
    expect(ids({ workshop: "uncataloged" })).toEqual(["3"]);
    expect(ids({ kind: "own" })).toEqual(["2"]);
    expect(ids({ kind: "external" })).toEqual(["1"]);
  });

  it("filtra por motivo, mecánico y conduce", () => {
    expect(ids({ reason: "paint" })).toEqual(["2"]);
    expect(ids({ mechanic: "m1" })).toEqual(["2"]);
    expect(ids({ conduce: "without" })).toEqual([]);
    expect(ids({ conduce: "with" })).toEqual(["1", "2", "3"]);
  });

  it("busca por vehículo, VIN, conduce, orden, taller y mecánico", () => {
    expect(ids({ q: "corolla" })).toEqual(["1"]);
    expect(ids({ q: "vin000000000002" })).toEqual(["2"]);
    expect(ids({ q: "cd-2026-3" })).toEqual(["3"]);
    expect(ids({ q: "ro-o1" })).toEqual(["2"]);
    expect(ids({ q: "otro taller" })).toEqual(["3"]);
    expect(ids({ q: "luis" })).toEqual(["2"]);
  });

  it("filtra por fecha de entrada en hora del dealer, incluyendo el día completo", () => {
    expect(ids({ state: "all", from: "2026-12-14", to: "2026-12-14" })).toEqual(["3"]);
    expect(ids({ state: "all", from: "2026-12-15" })).toEqual(["2"]);
    expect(ids({ state: "all", to: "2026-11-30" })).toEqual(["4"]);
  });

  it("detecta si hay filtros distintos del inicial", () => {
    expect(hasActiveWorkshopFilters(DEFAULT_WORKSHOP_VEHICLE_FILTERS)).toBe(false);
    expect(hasActiveWorkshopFilters({ ...DEFAULT_WORKSHOP_VEHICLE_FILTERS, kind: "own" })).toBe(true);
  });
});

describe("workshopVehicleKpis", () => {
  it("resume solo los vehículos que siguen adentro", () => {
    const rows = build(
      [
        exit({ id: "1", vehicle_id: "v1", workshop_id: "w-ext", out_at: "2026-12-12T16:00:00Z", expected_return_at: "2026-12-13T12:00:00Z" }),
        exit({ id: "2", vehicle_id: "v2", workshop_id: "w-ext", out_at: "2026-12-14T16:00:00Z" }),
        exit({ id: "3", vehicle_id: "v3", workshop_id: "w-own", out_at: "2026-12-16T16:00:00Z", returned_at: "2026-12-16T17:00:00Z" })
      ],
      [order({ id: "o1", vehicle_id: "v2", status: "ready" }), order({ id: "o2", vehicle_id: "v4" })]
    );
    expect(workshopVehicleKpis(rows)).toEqual({
      inside: 3,
      overdue: 1,
      ready: 1,
      withoutConduce: 1,
      averageDays: 2.7,
      byWorkshop: [
        { name: "Taller El Rápido", count: 2 },
        { name: NO_CONDUCE_WORKSHOP_LABEL, count: 1 }
      ]
    });
  });

  it("devuelve ceros si no hay vehículos adentro", () => {
    expect(workshopVehicleKpis([])).toEqual({ inside: 0, overdue: 0, ready: 0, withoutConduce: 0, averageDays: 0, byWorkshop: [] });
  });
});
