import { describe, expect, it } from "vitest";
import {
  FUEL_LEVELS,
  fuelLevelLabel,
  isFuelLevel,
  odometerReturnError,
  vehicleExitState
} from "@/lib/vehicle-exits";

const now = new Date("2026-12-11T15:00:00Z");

describe("vehicleExitState", () => {
  const open = { returned_at: null, voided_at: null, expected_return_at: null };

  it("una salida sin retorno ni hora esperada está abierta", () => {
    expect(vehicleExitState(open, now)).toBe("open");
  });

  it("pasa a atrasada cuando vence la hora esperada de regreso", () => {
    expect(vehicleExitState({ ...open, expected_return_at: "2026-12-11T14:00:00Z" }, now)).toBe("overdue");
    expect(vehicleExitState({ ...open, expected_return_at: "2026-12-11T16:00:00Z" }, now)).toBe("open");
  });

  it("devuelta y anulada cierran el conduce aunque haya vencido", () => {
    const late = { expected_return_at: "2026-12-11T14:00:00Z" };
    expect(vehicleExitState({ ...open, ...late, returned_at: "2026-12-11T14:30:00Z" }, now)).toBe("returned");
    expect(vehicleExitState({ ...open, ...late, voided_at: "2026-12-11T14:30:00Z" }, now)).toBe("voided");
  });

  it("un conduce enlazado a una venta que se cierra queda entregado, no devuelto", () => {
    const closed = { ...open, returned_at: "2026-12-11T14:30:00Z" };
    expect(vehicleExitState({ ...closed, sale_order_id: "venta-1" }, now)).toBe("delivered");
    expect(vehicleExitState({ ...closed, sale_order_id: null }, now)).toBe("returned");
    expect(vehicleExitState({ ...open, sale_order_id: "venta-1" }, now)).toBe("open");
    expect(vehicleExitState({ ...closed, sale_order_id: "venta-1", voided_at: "2026-12-11T15:00:00Z" }, now)).toBe("voided");
  });

  it("anulada tiene prioridad sobre devuelta", () => {
    expect(vehicleExitState({ returned_at: "2026-12-10T10:00:00Z", voided_at: "2026-12-11T10:00:00Z", expected_return_at: null }, now)).toBe("voided");
  });
});

describe("combustible", () => {
  it("reconoce solo los niveles definidos", () => {
    for (const level of FUEL_LEVELS) expect(isFuelLevel(level)).toBe(true);
    expect(isFuelLevel("reserva")).toBe(false);
  });

  it("muestra la etiqueta, el valor desconocido tal cual y un guion si falta", () => {
    expect(fuelLevelLabel("three_quarters")).toBe("3/4");
    expect(fuelLevelLabel("full")).toBe("Lleno");
    expect(fuelLevelLabel("otro")).toBe("otro");
    expect(fuelLevelLabel(null)).toBe("-");
  });
});

describe("odometerReturnError", () => {
  it("rechaza un kilometraje de regreso menor que el de salida", () => {
    expect(odometerReturnError(1000, 900)).toContain("no puede ser menor");
  });

  it("acepta igual o mayor, y no valida si falta alguno", () => {
    expect(odometerReturnError(1000, 1000)).toBeNull();
    expect(odometerReturnError(1000, 1040)).toBeNull();
    expect(odometerReturnError(null, 900)).toBeNull();
    expect(odometerReturnError(1000, undefined)).toBeNull();
  });
});
