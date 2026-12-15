import { describe, expect, it } from "vitest";
import {
  EXIT_TEXT_LIMITS,
  VEHICLE_EXIT_REASONS,
  cleanExitText,
  exitDateTimeError,
  exitDestinationError,
  exitHandoffLabel,
  exitRouteLabel,
  exitTextLengthError,
  exitWhereaboutsText,
  isInternalMoveReason,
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

  it("traduce los motivos de movimiento interno", () => {
    expect(vehicleExitReasonLabel("workshop")).toBe("Taller");
    expect(vehicleExitReasonLabel("paint")).toBe("Pintura");
    expect(vehicleExitReasonLabel("internal_transfer")).toBe("Traslado interno");
  });

  it("todo motivo tiene etiqueta en español distinta de su código", () => {
    for (const reason of VEHICLE_EXIT_REASONS) expect(vehicleExitReasonLabel(reason)).not.toBe(reason);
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

  it("acepta taller, pintura y traslado interno", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) expect(isVehicleExitReason(reason)).toBe(true);
  });
});

describe("texto libre del movimiento", () => {
  it("limpia espacios y guarda vacío como null", () => {
    expect(cleanExitText("  Taller  ")).toBe("Taller");
    expect(cleanExitText("   ")).toBeNull();
    expect(cleanExitText(undefined)).toBeNull();
    expect(cleanExitText("a\r\nb")).toBe("a\nb");
  });

  it("el destino solo es obligatorio en taller, pintura y traslado interno", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) {
      expect(exitDestinationError(reason, "")).toContain("destino");
      expect(exitDestinationError(reason, "   ")).toContain("destino");
      expect(exitDestinationError(reason, "Taller Norte")).toBeNull();
    }
    for (const reason of ["test_drive", "delivery", "external"]) expect(exitDestinationError(reason, "")).toBeNull();
  });

  it("avisa cuando un texto supera su límite", () => {
    expect(exitTextLengthError("El destino", "x".repeat(201), EXIT_TEXT_LIMITS.location)).toContain("200");
    expect(exitTextLengthError("El destino", "x".repeat(200), EXIT_TEXT_LIMITS.location)).toBeNull();
    expect(exitTextLengthError("El destino", null, EXIT_TEXT_LIMITS.location)).toBeNull();
  });

  it("describe el recorrido, quién entrega y recibe, y dónde está el vehículo", () => {
    expect(exitRouteLabel("Patio", "Taller")).toBe("Patio → Taller");
    expect(exitRouteLabel("Patio", null)).toBe("Desde Patio");
    expect(exitRouteLabel(null, "Taller")).toBe("Hacia Taller");
    expect(exitRouteLabel(" ", "")).toBe("-");
    expect(exitHandoffLabel({ handed_over_by: "Juan", received_by: "Luis", return_received_by: "Ana" })).toBe("Entrega: Juan · Recibe: Luis · Recibió al regreso: Ana");
    expect(exitHandoffLabel({})).toBe("-");
    expect(exitWhereaboutsText({ to_location: "Pintura Express", received_by: "Luis" })).toBe("Está en Pintura Express, con Luis.");
    expect(exitWhereaboutsText({ to_location: "Pintura Express" })).toBe("Está en Pintura Express.");
    expect(exitWhereaboutsText({ driver_name: "Pedro" })).toBe("Lo tiene Pedro.");
    expect(exitWhereaboutsText({})).toBeNull();
  });
});

describe("exitDateTimeError", () => {
  const now = new Date("2026-12-15T16:00:00.000Z");

  it("acepta una salida o un regreso pasados o de este momento", () => {
    expect(exitDateTimeError("salida", "2026-12-14T10:00:00.000Z", now)).toBeNull();
    expect(exitDateTimeError("salida", now.toISOString(), now)).toBeNull();
    expect(exitDateTimeError("regreso", "2026-12-15T12:00:00.000Z", now, "2026-12-15T09:00:00.000Z")).toBeNull();
  });

  it("tolera unos minutos de diferencia entre el reloj del navegador y el del servidor", () => {
    expect(exitDateTimeError("salida", "2026-12-15T16:04:00.000Z", now)).toBeNull();
    expect(exitDateTimeError("salida", "2026-12-15T16:06:00.000Z", now)).toContain("futuro");
  });

  it("no acepta fechas futuras ni inválidas", () => {
    expect(exitDateTimeError("salida", "2026-12-16T09:00:00.000Z", now)).toBe("La fecha y hora de salida no puede estar en el futuro");
    expect(exitDateTimeError("regreso", "2026-12-16T09:00:00.000Z", now)).toBe("La fecha y hora de regreso no puede estar en el futuro");
    expect(exitDateTimeError("salida", "no-es-fecha", now)).toBe("La fecha y hora de salida no es válida");
  });

  it("el regreso no puede ser anterior a la salida", () => {
    expect(exitDateTimeError("regreso", "2026-12-15T08:59:00.000Z", now, "2026-12-15T09:00:00.000Z")).toBe("La fecha y hora de regreso no puede ser anterior a la de salida");
    expect(exitDateTimeError("regreso", "2026-12-15T09:00:00.000Z", now, "2026-12-15T09:00:00.000Z")).toBeNull();
  });
});

describe("isInternalMoveReason", () => {
  it("reconoce solo taller, pintura y traslado interno", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) expect(isInternalMoveReason(reason)).toBe(true);
    for (const reason of ["test_drive", "delivery", "external", "otro", "", null, undefined]) expect(isInternalMoveReason(reason)).toBe(false);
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

  it("un vehículo vendido no puede ir a taller, pintura ni traslado, pero uno en el taller sí puede ir a pintura", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"] as const) {
      expect(vehicleExitBlockReason({ ...base, status: "sold", reason })).toContain("solo se puede registrar una salida por entrega");
      expect(vehicleExitBlockReason({ ...base, status: "in_repair", reason })).toBeNull();
    }
  });
});
