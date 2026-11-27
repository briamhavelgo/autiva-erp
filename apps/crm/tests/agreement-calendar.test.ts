import { describe, expect, it } from "vitest";
import {
  agreementToItem,
  applyFilters,
  deliveryToItem,
  groupByDay,
  isCalendarItemOverdue,
  localDateKey,
  localTime,
  monthGrid,
  monthKey,
  parseFilters,
  parseMonth,
  shiftMonth,
  type CalendarItem
} from "../src/lib/agreement-calendar";

function item(overrides: Partial<CalendarItem>): CalendarItem {
  return {
    key: "k",
    kind: "review",
    date: "2026-11-12",
    time: null,
    status: "pending",
    realDate: null,
    title: "Revisión",
    assignedTo: null,
    customerName: null,
    vehicleLabel: null,
    orderNo: null,
    orderId: null,
    customerId: null,
    agreementId: null,
    leadId: null,
    rescheduledFrom: null,
    ...overrides
  };
}

describe("fechas locales de Santo Domingo", () => {
  it("convierte un instante UTC a la fecha y hora locales (UTC-4)", () => {
    expect(localDateKey("2026-11-13T02:30:00.000Z")).toBe("2026-11-12");
    expect(localTime("2026-11-13T02:30:00.000Z")).toBe("22:30");
    expect(localDateKey("no es una fecha")).toBeNull();
  });
});

describe("meses y cuadrícula", () => {
  it("interpreta el mes pedido y cae en el de hoy si es inválido", () => {
    expect(parseMonth("2026-12", "2026-11-12")).toEqual({ year: 2026, month: 12 });
    expect(parseMonth("2026-13", "2026-11-12")).toEqual({ year: 2026, month: 11 });
    expect(parseMonth(undefined, "2026-11-12")).toEqual({ year: 2026, month: 11 });
    expect(monthKey({ year: 2026, month: 3 })).toBe("2026-03");
  });

  it("cambia de mes cruzando el año", () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });

  it("arma semanas de lunes a domingo que cubren el mes", () => {
    const grid = monthGrid({ year: 2026, month: 11 });
    expect(grid.every((week) => week.length === 7)).toBe(true);
    expect(grid[0]?.[0]?.date).toBe("2026-10-26");
    expect(grid.at(-1)?.[6]?.date).toBe("2026-12-06");
    const inMonth = grid.flat().filter((day) => day.inMonth);
    expect(inMonth).toHaveLength(30);
    expect(inMonth[0]?.date).toBe("2026-11-01");
  });

  it("un mes que empieza en lunes no lleva relleno al inicio", () => {
    const grid = monthGrid({ year: 2026, month: 6 });
    expect(grid[0]?.[0]).toEqual({ date: "2026-06-01", inMonth: true });
  });
});

describe("filtros", () => {
  const items = [
    item({ key: "a", kind: "gift", assignedTo: "11111111-1111-4111-8111-111111111111", status: "pending" }),
    item({ key: "b", kind: "delivery", assignedTo: "22222222-2222-4222-8222-222222222222", status: "fulfilled" }),
    item({ key: "c", kind: "gift", assignedTo: null, status: "cancelled" })
  ];

  it("lee solo valores válidos de la URL", () => {
    expect(parseFilters({ assigned_to: "no-uuid", kind: "x", status: "y" })).toEqual({ assignedTo: "", kind: "", status: "" });
    expect(parseFilters({ assigned_to: "11111111-1111-4111-8111-111111111111", kind: "gift", status: "pending" })).toEqual({
      assignedTo: "11111111-1111-4111-8111-111111111111",
      kind: "gift",
      status: "pending"
    });
  });

  it("filtra por responsable, tipo y estado", () => {
    expect(applyFilters(items, { assignedTo: "", kind: "", status: "" })).toHaveLength(3);
    expect(applyFilters(items, { assignedTo: "", kind: "gift", status: "" }).map((i) => i.key)).toEqual(["a", "c"]);
    expect(applyFilters(items, { assignedTo: "", kind: "gift", status: "pending" }).map((i) => i.key)).toEqual(["a"]);
    expect(applyFilters(items, { assignedTo: "22222222-2222-4222-8222-222222222222", kind: "", status: "" }).map((i) => i.key)).toEqual(["b"]);
  });
});

describe("vencidos", () => {
  it("solo vence un pendiente con fecha pasada; un cumplido o cancelado no", () => {
    expect(isCalendarItemOverdue({ status: "pending", date: "2026-11-10" }, "2026-11-12")).toBe(true);
    expect(isCalendarItemOverdue({ status: "pending", date: "2026-11-12" }, "2026-11-12")).toBe(false);
    expect(isCalendarItemOverdue({ status: "fulfilled", date: "2026-11-10" }, "2026-11-12")).toBe(false);
    expect(isCalendarItemOverdue({ status: "cancelled", date: "2026-11-10" }, "2026-11-12")).toBe(false);
  });
});

describe("agrupar por día", () => {
  it("agrupa y ordena por hora (los de solo fecha al final)", () => {
    const grouped = groupByDay([
      item({ key: "1", date: "2026-11-12", time: null, title: "B" }),
      item({ key: "2", date: "2026-11-12", time: "09:00", title: "A" }),
      item({ key: "3", date: "2026-11-13", time: null, title: "C" })
    ]);
    expect(grouped.get("2026-11-12")?.map((i) => i.key)).toEqual(["2", "1"]);
    expect(grouped.get("2026-11-13")?.map((i) => i.key)).toEqual(["3"]);
  });
});

describe("conversión de fuentes", () => {
  it("un acuerdo reprogramado conserva la fecha original", () => {
    const converted = agreementToItem({
      id: "ag1",
      sale_order_id: "o1",
      agreement_type: "gift",
      description: "Tapetes",
      assigned_to: "u1",
      committed_date: "2026-12-20",
      original_committed_date: "2026-12-01",
      status: "pending",
      fulfilled_on: null,
      customer_id: "c1",
      customers: { full_name: "Ana" },
      vehicles: { make: "Toyota", model: "Corolla", year: 2023 },
      sale_orders: { order_no: "OV-1" }
    });
    expect(converted).toMatchObject({ kind: "gift", date: "2026-12-20", rescheduledFrom: "2026-12-01", orderNo: "OV-1", vehicleLabel: "Toyota Corolla 2023" });
  });

  it("un acuerdo con hora la lleva al calendario en HH:MM y sin hora queda sin hora", () => {
    const base = {
      id: "ag3", sale_order_id: "o1", agreement_type: "review", description: "Revisión", assigned_to: "u1",
      committed_date: "2026-12-05", original_committed_date: "2026-12-05", status: "pending", fulfilled_on: null,
      customer_id: "c1", customers: { full_name: "Ana" }, vehicles: null, sale_orders: null
    };
    expect(agreementToItem({ ...base, committed_time: "10:30:00" }).time).toBe("10:30");
    expect(agreementToItem({ ...base, committed_time: null }).time).toBeNull();
    expect(agreementToItem(base).time).toBeNull();
  });

  it("un acuerdo sin cambio de fecha no marca reprogramación y un tipo desconocido cae en otro", () => {
    const converted = agreementToItem({
      id: "ag2", sale_order_id: "o1", agreement_type: "raro", description: "x", assigned_to: null,
      committed_date: "2026-12-01", original_committed_date: "2026-12-01", status: "fulfilled", fulfilled_on: "2026-12-02",
      customer_id: null, customers: null, vehicles: null, sale_orders: null
    });
    expect(converted).toMatchObject({ kind: "other", rescheduledFrom: null, status: "fulfilled", realDate: "2026-12-02" });
  });

  it("una entrega programada toma la fecha y la hora locales y mapea el estado", () => {
    const converted = deliveryToItem({
      id: "d1", lead_id: "l1", assigned_to: "u1", scheduled_at: "2026-11-13T14:00:00.000Z",
      completed_at: "2026-11-13T15:10:00.000Z", status: "completed", note: null, leads: { name: "Pedro" }
    });
    expect(converted).toMatchObject({ kind: "delivery", date: "2026-11-13", time: "10:00", status: "fulfilled", realDate: "2026-11-13", leadId: "l1", title: "Entrega del vehículo" });
  });
});
