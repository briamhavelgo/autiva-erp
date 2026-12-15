import { describe, expect, it } from "vitest";
import {
  conducesReportStatus,
  conducesSummaryItems,
  fetchConducesReport,
  toConducesCsv,
  type ConducesReportRow
} from "@/lib/conduces-reports";
import { OPERATIONAL_REPORT_HEADERS, OPERATIONAL_REPORTS, parseReportFilters } from "@/lib/operational-reports";
import { buildDailyAlerts } from "@/lib/time-alerts";

const now = new Date("2026-12-11T18:00:00.000Z");

function row(overrides: Partial<ConducesReportRow> = {}): ConducesReportRow {
  return {
    id: "e1",
    conduce_no: "CD-2026-0001",
    out_at: "2026-12-11T15:00:00.000Z",
    reason: "test_drive",
    vehicle_id: "v1",
    vehicle: "STK-1 · Toyota Corolla 2021",
    vin: "VIN0001",
    customer: "Cliente Uno",
    driver: "Juan Pérez",
    from_location: "",
    to_location: "",
    handed_over_by: "",
    received_by: "",
    condition_out: "",
    return_condition: "",
    return_received_by: "",
    expected_return_at: "2026-12-11T17:00:00.000Z",
    returned_at: null,
    odometer_out: 1000,
    odometer_in: null,
    fuel_out: "half",
    fuel_in: null,
    state: "overdue",
    signed: false,
    sale_order_id: null,
    order_no: "",
    ...overrides
  };
}

describe("reporte de conduces: definición", () => {
  it("usa el permiso del módulo de inventario y trae una cabecera por columna", () => {
    expect(OPERATIONAL_REPORTS.conduces.module).toBe("inventory");
    expect(OPERATIONAL_REPORT_HEADERS.conduces).toHaveLength(23);
  });

  it("el filtro de estado acepta los estados de la lista y «sin firma»; ignora lo demás", () => {
    expect(conducesReportStatus("active")).toBe("active");
    expect(conducesReportStatus("overdue")).toBe("overdue");
    expect(conducesReportStatus("unsigned")).toBe("unsigned");
    expect(conducesReportStatus("returned")).toBe("returned");
    expect(conducesReportStatus("voided")).toBe("voided");
    expect(conducesReportStatus("open")).toBeNull();
    expect(conducesReportStatus("all")).toBeNull();
    expect(conducesReportStatus("raro")).toBeNull();
    expect(conducesReportStatus(undefined)).toBeNull();
  });
});

describe("toConducesCsv", () => {
  it("exporta etiquetas en español, horas de República Dominicana y firma", () => {
    const csv = toConducesCsv([row(), row({ id: "e2", conduce_no: "CD-2026-0002", state: "voided", signed: false })]);
    const [header, first = "", second = ""] = csv.trim().split(/\r?\n/);
    expect(header).toBe(OPERATIONAL_REPORT_HEADERS.conduces.map((name) => `"${name}"`).join(","));
    expect(first).toContain("CD-2026-0001");
    expect(first).toContain("Prueba de manejo");
    expect(first).toContain("11/12/2026, 11:00"); // 15:00 UTC = 11:00 en Santo Domingo
    expect(first).toContain("Atrasado");
    expect(first).toContain("\"1/2\"");
    expect(first.endsWith("\"Atrasado\",\"No\",\"\"")).toBe(true);
    // Un conduce anulado no se firma: la columna queda vacía.
    expect(second).toContain("Anulado");
    expect(second.endsWith("\"Anulado\",\"\",\"\"")).toBe(true);
  });
});

describe("toConducesCsv: traslado interno", () => {
  it("exporta ubicaciones, personas y condiciones de salida y de regreso", () => {
    const csv = toConducesCsv([row({
      reason: "workshop", from_location: "Patio principal", to_location: "Taller El Rápido", handed_over_by: "Juan Pérez", received_by: "Luis",
      condition_out: "Rayón en la puerta", return_condition: "Sin rayón", return_received_by: "Ana Gómez", state: "returned"
    })]);
    const [header, first = ""] = csv.trim().split(/\r?\n/);
    const columns = header!.split(",").map((name) => name.replace(/"/g, ""));
    const cells = first.split("\",\"").map((cell) => cell.replace(/^"|"$/g, ""));
    const at = (name: string) => cells[columns.indexOf(name)];
    expect(first).toContain("Taller");
    expect(at("Ubicación de salida")).toBe("Patio principal");
    expect(at("Destino")).toBe("Taller El Rápido");
    expect(at("Entrega")).toBe("Juan Pérez");
    expect(at("Recibe")).toBe("Luis");
    expect(at("Condición de salida")).toBe("Rayón en la puerta");
    expect(at("Condición de regreso")).toBe("Sin rayón");
    expect(at("Recibió al regreso")).toBe("Ana Gómez");
  });
});

describe("conducesSummaryItems", () => {
  it("cuenta fuera ahora, atrasados, sin firma, cerrados y anulados", () => {
    const items = Object.fromEntries(
      conducesSummaryItems([
        row({ state: "open" }),
        row({ state: "overdue" }),
        row({ state: "returned", signed: true }),
        row({ state: "delivered", signed: false }),
        row({ state: "voided" })
      ]).map((item) => [item.label, item.value])
    );
    expect(items).toEqual({
      Conduces: "5",
      "Fuera ahora": "2",
      Atrasados: "1",
      "Sin firma": "3",
      "Entregados o devueltos": "2",
      Anulados: "1"
    });
  });
});

// Constructor de consultas falso: registra las llamadas y responde con las filas indicadas.
function fakeSupabase(tables: Record<string, unknown[]>) {
  const calls: Array<{ table: string; method: string; args: unknown[] }> = [];
  const from = (table: string) => {
    const builder: Record<string, unknown> = {};
    const chain = new Proxy(builder, {
      get(_target, method: string) {
        if (method === "then") return undefined;
        return (...args: unknown[]) => {
          calls.push({ table, method, args });
          if (method === "range") return Promise.resolve({ data: tables[table] ?? [], error: null });
          if (method === "limit" || (table === "sale_orders" && method === "in")) return Promise.resolve({ data: tables[table] ?? [], error: null });
          if (table === "vehicles" && method === "or") return chain;
          return chain;
        };
      }
    });
    return chain;
  };
  return { client: { from } as never, calls };
}

describe("fetchConducesReport", () => {
  const exitRow = {
    id: "e1", conduce_no: "CD-2026-0001", vehicle_id: "v1", reason: "delivery", customer_name: "Cliente Uno", driver_name: null,
    out_at: "2026-12-11T15:00:00.000Z", returned_at: null, expected_return_at: "2026-12-11T17:00:00.000Z",
    odometer_out: 1000, odometer_in: null, fuel_out: null, fuel_in: null, voided_at: null, signed_at: null,
    sale_order_id: "o1", vehicles: { stock_no: "STK-1", make: "Toyota", model: "Corolla", year: 2021, vin: "VIN0001" }
  };

  it("arma cada fila con el estado a la fecha dada, el vehículo y el número de la venta", async () => {
    const { client } = fakeSupabase({ vehicle_exits: [exitRow], sale_orders: [{ id: "o1", order_no: "OV-1" }] });
    const rows = await fetchConducesReport(client, "d1", parseReportFilters({}), now);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      conduce_no: "CD-2026-0001", state: "overdue", vehicle: "STK-1 · Toyota Corolla 2021", vin: "VIN0001",
      customer: "Cliente Uno", order_no: "OV-1", signed: false
    });
    expect(rows[0]).toMatchObject({ from_location: "", to_location: "", received_by: "", return_received_by: "" });
  });

  it("«sin firma» filtra los conduces sin archivo firmado y sin anular", async () => {
    const { client, calls } = fakeSupabase({ vehicle_exits: [] });
    await fetchConducesReport(client, "d1", parseReportFilters({ status: "unsigned" }), now);
    const exitCalls = calls.filter((call) => call.table === "vehicle_exits");
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "is", args: ["signed_at", null] });
    expect(exitCalls).toContainEqual({ table: "vehicle_exits", method: "is", args: ["voided_at", null] });
  });

  it("filtra por cliente y por rango de fechas del día de salida", async () => {
    const { client, calls } = fakeSupabase({ vehicle_exits: [] });
    await fetchConducesReport(client, "d1", parseReportFilters({ customer: "Cliente % Uno", from: "2026-12-01", to: "2026-12-10" }), now);
    expect(calls).toContainEqual({ table: "vehicle_exits", method: "ilike", args: ["customer_name", "%Cliente  Uno%"] });
    expect(calls).toContainEqual({ table: "vehicle_exits", method: "gte", args: ["out_at", "2026-12-01T00:00:00-04:00"] });
    expect(calls).toContainEqual({ table: "vehicle_exits", method: "lt", args: ["out_at", "2026-12-11T00:00:00-04:00"] });
  });

  it("si el VIN o stock no corresponde a ningún vehículo, no consulta los conduces", async () => {
    const { client, calls } = fakeSupabase({ vehicles: [], vehicle_exits: [exitRow] });
    const rows = await fetchConducesReport(client, "d1", parseReportFilters({ vin: "NOEXISTE" }), now);
    expect(rows).toEqual([]);
    expect(calls.some((call) => call.table === "vehicle_exits")).toBe(false);
  });
});

describe("alerta de conduces atrasados", () => {
  const base = { date: "2026-12-11", period: "202611", overdue: [], lowStock: { available: 10, threshold: 3 }, aged: { count: 0, days: 60 }, missingFiscal: [] };

  it("avisa con una clave por día y enlaza a los atrasados", () => {
    const alerts = buildDailyAlerts({ ...base, overdueConduces: 2 });
    expect(alerts).toEqual([
      expect.objectContaining({ type: "conduces_overdue", title: "Conduces atrasados: 2 vehículos", link: "/conduces?state=overdue", dedupe_key: "conduces-overdue:2026-12-11" })
    ]);
    expect(buildDailyAlerts({ ...base, overdueConduces: 1 })[0]?.title).toBe("Conduces atrasados: 1 vehículo");
  });

  it("no avisa si no hay atrasados", () => {
    expect(buildDailyAlerts({ ...base, overdueConduces: 0 })).toEqual([]);
    expect(buildDailyAlerts(base)).toEqual([]);
  });
});
