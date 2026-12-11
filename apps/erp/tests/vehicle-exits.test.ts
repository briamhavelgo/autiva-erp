import { describe, expect, it } from "vitest";
import {
  VEHICLE_EXIT_REASONS,
  isVehicleExitReason,
  vehicleExitBlockReason,
  vehicleExitReasonLabel
} from "@/lib/vehicle-exits";

const base = { status: "available", reason: "test_drive" as const, hasInvoicedSale: false, openExitOutAt: null };

describe("vehicleExitReasonLabel", () => {
  it("traduce los motivos conocidos", () => {
    expect(vehicleExitReasonLabel("test_drive")).toBe("Prueba de manejo");
    expect(vehicleExitReasonLabel("delivery")).toBe("Entrega");
    expect(vehicleExitReasonLabel("external")).toBe("Externo");
  });

  it("muestra tal cual un motivo desconocido y un guion si no hay", () => {
    expect(vehicleExitReasonLabel("traslado")).toBe("traslado");
    expect(vehicleExitReasonLabel(null)).toBe("-");
    expect(vehicleExitReasonLabel("")).toBe("-");
  });
});

describe("isVehicleExitReason", () => {
  it("acepta solo los motivos del formulario", () => {
    for (const reason of VEHICLE_EXIT_REASONS) expect(isVehicleExitReason(reason)).toBe(true);
    expect(isVehicleExitReason("otro")).toBe(false);
  });
});

describe("vehicleExitBlockReason", () => {
  it("permite salir a un vehículo disponible, en stock, reservado o consignado", () => {
    for (const status of ["available", "in_stock", "reserved", "consigned"]) {
      expect(vehicleExitBlockReason({ ...base, status })).toBeNull();
    }
  });

  it("no permite una segunda salida mientras hay una abierta", () => {
    const message = vehicleExitBlockReason({ ...base, openExitOutAt: "2026-12-10T15:00:00Z" });
    expect(message).toContain("ya tiene una salida abierta");
  });

  it("la salida abierta tiene prioridad sobre cualquier otra razón", () => {
    const message = vehicleExitBlockReason({ ...base, status: "lost", openExitOutAt: "2026-12-10T15:00:00Z" });
    expect(message).toContain("ya tiene una salida abierta");
  });

  it("no deja salir a vehículos que no están en el dealer", () => {
    for (const status of ["in_transit", "in_auction", "returned", "lost"]) {
      for (const reason of VEHICLE_EXIT_REASONS) {
        expect(vehicleExitBlockReason({ ...base, status, reason })).toContain("No se puede registrar la salida");
      }
    }
  });

  it("un vehículo vendido solo sale por entrega", () => {
    expect(vehicleExitBlockReason({ ...base, status: "sold", reason: "test_drive" })).toContain("solo se puede registrar una salida por entrega");
    expect(vehicleExitBlockReason({ ...base, status: "sold", reason: "external" })).toContain("solo se puede registrar una salida por entrega");
    expect(vehicleExitBlockReason({ ...base, status: "sold", reason: "delivery" })).toBeNull();
  });

  it("una venta facturada se trata como vendido aunque el estado no lo diga", () => {
    expect(vehicleExitBlockReason({ ...base, hasInvoicedSale: true })).toContain("ya está vendido");
    expect(vehicleExitBlockReason({ ...base, hasInvoicedSale: true, reason: "delivery" })).toBeNull();
  });

  it("no permite una prueba de manejo en el taller, pero sí otros motivos", () => {
    expect(vehicleExitBlockReason({ ...base, status: "in_repair" })).toContain("taller");
    expect(vehicleExitBlockReason({ ...base, status: "in_repair", reason: "external" })).toBeNull();
  });
});
