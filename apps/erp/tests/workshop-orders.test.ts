import { describe, expect, it } from "vitest";
import {
  FALLBACK_VEHICLE_STATUS,
  isClosingRepairStatus,
  parseRepairOrderForm,
  parseTransferForm,
  repairOrderNeedsConduce,
  restoredVehicleStatus,
  shouldRestoreVehicleStatus,
  vehicleStatusBeforeRepair
} from "@/lib/workshop-orders";

describe("estado del vehículo alrededor de la orden", () => {
  it("guarda el estado actual al abrir la orden", () => {
    expect(vehicleStatusBeforeRepair("available", null)).toBe("available");
    expect(vehicleStatusBeforeRepair("in_stock", "available")).toBe("in_stock");
  });

  it("si ya estaba en taller conserva el estado guardado por la otra orden", () => {
    expect(vehicleStatusBeforeRepair("in_repair", "available")).toBe("available");
    expect(vehicleStatusBeforeRepair("in_repair", null)).toBeNull();
    expect(vehicleStatusBeforeRepair("in_repair", "in_repair")).toBeNull();
  });

  it("restaura el estado guardado y, si no se sabe, usa en inventario", () => {
    expect(restoredVehicleStatus("available")).toBe("available");
    expect(restoredVehicleStatus(null)).toBe(FALLBACK_VEHICLE_STATUS);
    expect(restoredVehicleStatus("in_repair")).toBe(FALLBACK_VEHICLE_STATUS);
  });

  it("reconoce los estados que cierran la orden", () => {
    expect(isClosingRepairStatus("delivered")).toBe(true);
    expect(isClosingRepairStatus("cancelled")).toBe(true);
    expect(isClosingRepairStatus("ready")).toBe(false);
    expect(isClosingRepairStatus("in_progress")).toBe(false);
  });

  it("solo restaura si la orden se cierra, el vehículo sigue en taller y no quedan otras órdenes abiertas", () => {
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "delivered", vehicleStatus: "in_repair", otherOpenOrders: 0 })).toBe(true);
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "cancelled", vehicleStatus: "in_repair", otherOpenOrders: 0 })).toBe(true);
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "ready", vehicleStatus: "in_repair", otherOpenOrders: 0 })).toBe(false);
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "delivered", vehicleStatus: "sold", otherOpenOrders: 0 })).toBe(false);
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "delivered", vehicleStatus: "in_repair", otherOpenOrders: 1 })).toBe(false);
    expect(shouldRestoreVehicleStatus({ newOrderStatus: "delivered", vehicleStatus: null, otherOpenOrders: 0 })).toBe(false);
  });
});

describe("repairOrderNeedsConduce", () => {
  it("externo siempre, propio solo si se marca y sin taller nunca", () => {
    expect(repairOrderNeedsConduce("external", false)).toBe(true);
    expect(repairOrderNeedsConduce("own", false)).toBe(false);
    expect(repairOrderNeedsConduce("own", true)).toBe(true);
    expect(repairOrderNeedsConduce(null, true)).toBe(false);
    expect(repairOrderNeedsConduce(undefined, false)).toBe(false);
  });
});

describe("parseRepairOrderForm", () => {
  it("exige el vehículo", () => {
    expect(parseRepairOrderForm({ vehicle_id: "  " })).toEqual({ ok: false, error: "Vehículo requerido" });
  });

  it("sin taller o con «none» es reparación interna", () => {
    for (const workshop of [undefined, "", "none"]) {
      const parsed = parseRepairOrderForm({ vehicle_id: "v1", workshop_id: workshop });
      expect(parsed.ok && parsed.value.workshopId).toBeNull();
    }
  });

  it("lee taller, casilla, descripción y regreso esperado", () => {
    const parsed = parseRepairOrderForm({ vehicle_id: "v1", description: " Frenos ", workshop_id: "w1", register_conduce: "on", expected_return_at: "2026-12-20T10:00" });
    expect(parsed).toEqual({ ok: true, value: { vehicleId: "v1", description: "Frenos", workshopId: "w1", registerConduce: true, expectedReturn: "2026-12-20T10:00" } });
  });

  it("sin la casilla no registra conduce", () => {
    const parsed = parseRepairOrderForm({ vehicle_id: "v1", workshop_id: "w1" });
    expect(parsed.ok && parsed.value.registerConduce).toBe(false);
  });
});

describe("parseTransferForm", () => {
  it("exige conduce y taller destino", () => {
    expect(parseTransferForm({ workshop_id: "w2" })).toEqual({ ok: false, error: "Conduce requerido" });
    expect(parseTransferForm({ exit_id: "e1", workshop_id: "none" })).toEqual({ ok: false, error: "Elige el taller al que va el vehículo" });
  });

  it("lee quién recibe y las notas, y valida sus límites", () => {
    expect(parseTransferForm({ exit_id: "e1", workshop_id: "w2", received_by: " Luis ", notes: " Pintura " }))
      .toEqual({ ok: true, value: { exitId: "e1", workshopId: "w2", receivedBy: "Luis", notes: "Pintura" } });
    expect(parseTransferForm({ exit_id: "e1", workshop_id: "w2", received_by: "x".repeat(121) }).ok).toBe(false);
    expect(parseTransferForm({ exit_id: "e1", workshop_id: "w2", notes: "x".repeat(1001) }).ok).toBe(false);
  });
});
