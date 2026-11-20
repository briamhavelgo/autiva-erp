import { describe, expect, it } from "vitest";
import { canAuthorizeDelivery, dealerLocalToIso, isoToDealerLocal, saleDeliverySchema } from "../src/lib/sale-delivery";

const valid = {
  order_id: "11111111-1111-4111-8111-111111111111",
  delivered_at: "2026-11-18T14:30",
  odometer_km: "45,210",
  received_by: "  Juan Pérez  ",
  vehicle_condition: "Rayón leve en el parachoques",
  accessories: "",
  keys_count: "2",
  documents_delivered: "Matrícula y copia de la factura",
  pending_commitments: ""
};

describe("saleDeliverySchema", () => {
  it("acepta una entrega completa y recorta espacios", () => {
    const parsed = saleDeliverySchema.parse(valid);
    expect(parsed.received_by).toBe("Juan Pérez");
    expect(parsed.odometer_km).toBe(45210);
    expect(parsed.keys_count).toBe(2);
    expect(parsed.delivered_at).toBe("2026-11-18T18:30:00.000Z");
  });

  it.each([
    [{ delivered_at: "" }, "fecha y hora"],
    [{ delivered_at: "2026-02-30T10:00" }, "fecha y hora"],
    [{ delivered_at: "18/11/2026 14:30" }, "fecha y hora"],
    [{ odometer_km: "" }, "kilometraje"],
    [{ odometer_km: "-1" }, "kilometraje"],
    [{ odometer_km: "12.5" }, "kilometraje"],
    [{ received_by: "   " }, "Quién recibe"],
    [{ vehicle_condition: "" }, "estado del vehículo"],
    [{ keys_count: "" }, "llaves"],
    [{ keys_count: "21" }, "llaves"],
    [{ documents_delivered: " " }, "documentos"],
    [{ vehicle_condition: "x".repeat(2001) }, "2,000"],
    [{ order_id: "abc" }, "Orden"]
  ])("rechaza %j", (override, fragment) => {
    const result = saleDeliverySchema.safeParse({ ...valid, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain(fragment);
  });

  it("los accesorios y los compromisos pendientes son opcionales y los saltos de línea se guardan como LF", () => {
    const parsed = saleDeliverySchema.parse({ ...valid, accessories: "Gato\r\nTriángulo", pending_commitments: "Segunda llave" });
    expect(parsed.accessories).toBe("Gato\nTriángulo");
    expect(parsed.pending_commitments).toBe("Segunda llave");
    expect(saleDeliverySchema.parse(valid).accessories).toBe("");
  });
});

describe("hora del concesionario", () => {
  it("convierte la hora local de Santo Domingo (UTC-4) a un instante y de vuelta", () => {
    expect(dealerLocalToIso("2026-11-18T14:30")).toBe("2026-11-18T18:30:00.000Z");
    expect(dealerLocalToIso("2026-11-18T23:30")).toBe("2026-11-19T03:30:00.000Z");
    expect(isoToDealerLocal("2026-11-19T03:30:00.000Z")).toBe("2026-11-18T23:30");
    expect(isoToDealerLocal(dealerLocalToIso("2026-07-01T00:05") as string)).toBe("2026-07-01T00:05");
  });

  it("rechaza fechas inexistentes o con otro formato", () => {
    expect(dealerLocalToIso("2026-02-29T10:00")).toBeNull();
    expect(dealerLocalToIso("2026-11-18T25:00")).toBeNull();
    expect(dealerLocalToIso("2026-11-18 14:30")).toBeNull();
  });
});

describe("quién autoriza la entrega", () => {
  it("solo el dueño y el administrador", () => {
    for (const role of ["owner", "admin"]) expect(canAuthorizeDelivery(role)).toBe(true);
    for (const role of ["manager", "sales", "viewer", "service", "finance", null, undefined]) expect(canAuthorizeDelivery(role)).toBe(false);
  });
});
