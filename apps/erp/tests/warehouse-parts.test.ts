import { describe, expect, it } from "vitest";
import { canAccessPath } from "@/lib/module-access-path";
import { canEditModule, canViewModule } from "@/lib/permissions";
import {
  MOVEMENTS_PAGE_SIZE,
  isValidVin,
  movementPageRange,
  parseMovementPage,
  parsePartFilter,
  normalizeVin,
  partEntrySchema,
  partExitError,
  partExitSchema,
  partSchema,
  partVinSchema,
  summarizeStockByWarehouse,
  vinDiffers,
  warehouseErrorMessage,
  warehouseSchema
} from "@/lib/warehouse-parts";

const WAREHOUSE = "11111111-1111-4111-8111-111111111111";
const PART = "22222222-2222-4222-8222-222222222222";

const individual = { kind: "individual", assigned_vin: "VINFICTICIO0000001", quantity_on_hand: 1 };
const assignedGroup = { kind: "group", assigned_vin: "VINFICTICIO0000002", quantity_on_hand: 4 };
const freeGroup = { kind: "group", assigned_vin: null, quantity_on_hand: 10 };

function firstMessage(schema: { safeParse: (input: unknown) => { success: boolean; error?: { issues: { message: string }[] } } }, input: unknown): string | null {
  const parsed = schema.safeParse(input);
  return parsed.success ? null : parsed.error?.issues[0]?.message ?? "error";
}

describe("almacén de piezas: permisos", () => {
  it("servicio y gerencia operan el almacén; mecánico y solo lectura consultan; ventas y finanzas no entran", () => {
    for (const role of ["owner", "admin", "manager", "service"]) {
      expect(canEditModule(role, "warehouse")).toBe(true);
      expect(canViewModule(role, "warehouse")).toBe(true);
    }
    for (const role of ["mechanic", "viewer"]) {
      expect(canEditModule(role, "warehouse")).toBe(false);
      expect(canViewModule(role, "warehouse")).toBe(true);
    }
    for (const role of ["sales", "finance"]) {
      expect(canViewModule(role, "warehouse")).toBe(false);
      expect(canAccessPath(role, "/warehouse")).toBe(false);
    }
    expect(canAccessPath("mechanic", "/warehouse")).toBe(true);
  });
});

describe("almacén de piezas: chasis", () => {
  it("normaliza el VIN como la base: mayúsculas y sin espacios", () => {
    expect(normalizeVin("  vinficticio 0000001 ")).toBe("VINFICTICIO0000001");
    expect(normalizeVin("nze141-6012345")).toBe("NZE141-6012345");
    expect(normalizeVin("   ")).toBeNull();
    expect(normalizeVin(null)).toBeNull();
  });

  it("acepta letras, números y guiones de 5 a 32 caracteres", () => {
    expect(isValidVin("NZE141-6012345")).toBe(true);
    expect(isValidVin(null)).toBe(true);
    expect(isValidVin("ABC")).toBe(false);
    expect(isValidVin("VIN*MALO")).toBe(false);
    expect(isValidVin("A".repeat(33))).toBe(false);
  });

  it("detecta cuándo el VIN de destino difiere del asignado", () => {
    expect(vinDiffers("VINFICTICIO0000001", " vinficticio0000001 ")).toBe(false);
    expect(vinDiffers("VINFICTICIO0000001", "VINFICTICIO0000002")).toBe(true);
    expect(vinDiffers("VINFICTICIO0000001", "")).toBe(false);
    expect(vinDiffers(null, "VINFICTICIO0000002")).toBe(false);
  });
});

describe("almacén de piezas: alta", () => {
  const base = { warehouse_id: WAREHOUSE, kind: "individual", name: "Faro delantero izquierdo", part_number: "", assigned_vin: " vinficticio0000001 ", quantity: 1, notes: "" };

  it("registra una pieza individual con su chasis normalizado", () => {
    const parsed = partSchema.safeParse(base);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data).toMatchObject({ assigned_vin: "VINFICTICIO0000001", part_number: null, notes: null, quantity: 1 });
  });

  it("toda pieza individual requiere chasis y una sola unidad", () => {
    expect(firstMessage(partSchema, { ...base, assigned_vin: "  " })).toBe("Toda pieza individual requiere el chasis (VIN) del vehículo");
    expect(firstMessage(partSchema, { ...base, quantity: 2 })).toBe("Una pieza individual se registra con una sola unidad");
  });

  it("un grupo puede quedar sin vehículo y lleva cantidad entera positiva", () => {
    const group = { ...base, kind: "group", assigned_vin: "", quantity: "12" };
    const parsed = partSchema.safeParse(group);
    expect(parsed.success && parsed.data).toMatchObject({ assigned_vin: null, quantity: 12 });
    expect(firstMessage(partSchema, { ...group, quantity: "0" })).toBe("La cantidad debe ser mayor que cero");
    expect(firstMessage(partSchema, { ...group, quantity: "1.5" })).toBe("La cantidad debe ser un número entero");
    expect(firstMessage(partSchema, { ...group, quantity: "" })).toBe("La cantidad debe ser mayor que cero");
  });

  it("rechaza chasis con formato inválido, almacén ausente y tipo desconocido", () => {
    expect(firstMessage(partSchema, { ...base, assigned_vin: "VIN*MALO" })).toBe("El VIN solo admite letras, números y guiones (5 a 32 caracteres)");
    expect(firstMessage(partSchema, { ...base, warehouse_id: "" })).toBe("Selecciona el almacén");
    expect(firstMessage(partSchema, { ...base, kind: "caja" })).toBe("Indica si es una pieza individual o un grupo");
  });

  it("valida el almacén", () => {
    expect(firstMessage(warehouseSchema, { name: " ", location: "" })).toBe("Escribe el nombre del almacén");
    const parsed = warehouseSchema.safeParse({ name: " Almacén Principal ", location: "" });
    expect(parsed.success && parsed.data).toEqual({ name: "Almacén Principal", location: null });
  });
});

describe("almacén de piezas: salidas", () => {
  it("un grupo sin vehículo asignado sale sin chasis", () => {
    expect(partExitError(freeGroup, { quantity: 3, destination_vin: null, reason: null })).toBeNull();
    expect(partExitError(freeGroup, { quantity: 3, destination_vin: "VINFICTICIO0000009", reason: null })).toBeNull();
  });

  it("no sale más de lo que hay", () => {
    expect(partExitError(freeGroup, { quantity: 11, destination_vin: null, reason: null })).toBe("No hay existencia suficiente: quedan 10 en el almacén");
    expect(partExitError({ ...individual, quantity_on_hand: 0 }, { quantity: 1, destination_vin: "VINFICTICIO0000001", reason: null }))
      .toBe("No hay existencia suficiente: quedan 0 en el almacén");
  });

  it("una pieza o un grupo asignado exige digitar el VIN de destino", () => {
    const message = "Digita el VIN del vehículo de destino: la pieza está asignada a un vehículo";
    expect(partExitError(individual, { quantity: 1, destination_vin: null, reason: null })).toBe(message);
    expect(partExitError(assignedGroup, { quantity: 1, destination_vin: null, reason: "Sin VIN a mano" })).toBe(message);
  });

  it("si el VIN coincide no pide motivo; si difiere lo exige", () => {
    expect(partExitError(individual, { quantity: 1, destination_vin: "VINFICTICIO0000001", reason: null })).toBeNull();
    expect(partExitError(individual, { quantity: 1, destination_vin: "VINFICTICIO0000002", reason: null }))
      .toBe("Indica el motivo: el VIN de destino (VINFICTICIO0000002) no coincide con el asignado (VINFICTICIO0000001)");
    expect(partExitError(individual, { quantity: 1, destination_vin: "VINFICTICIO0000002", reason: " no " })).not.toBeNull();
    expect(partExitError(individual, { quantity: 1, destination_vin: "VINFICTICIO0000002", reason: "El faro del otro vehículo llegó roto" })).toBeNull();
  });

  it("normaliza y valida el formulario de salida, entrada y cambio de chasis", () => {
    const exit = partExitSchema.safeParse({ part_id: PART, quantity: "2", destination_vin: " vinficticio0000002 ", reason: "", notes: "" });
    expect(exit.success && exit.data).toMatchObject({ quantity: 2, destination_vin: "VINFICTICIO0000002", reason: null, notes: null });
    expect(firstMessage(partExitSchema, { part_id: PART, quantity: "0", destination_vin: "", reason: "", notes: "" })).toBe("La cantidad debe ser mayor que cero");
    expect(firstMessage(partExitSchema, { part_id: PART, quantity: "1", destination_vin: "VIN MALO!", reason: "", notes: "" }))
      .toBe("El VIN solo admite letras, números y guiones (5 a 32 caracteres)");
    expect(firstMessage(partEntrySchema, { part_id: "x", quantity: "1", notes: "" })).toBe("Pieza inválida");
    const vin = partVinSchema.safeParse({ part_id: PART, vin: "", reason: "" });
    expect(vin.success && vin.data).toMatchObject({ vin: null, reason: null });
  });
});

describe("almacén de piezas: existencias por almacén", () => {
  it("suma piezas con existencia y unidades por almacén", () => {
    const summary = summarizeStockByWarehouse([
      { warehouse_id: "a", quantity_on_hand: 1 },
      { warehouse_id: "a", quantity_on_hand: 10 },
      { warehouse_id: "a", quantity_on_hand: 0 },
      { warehouse_id: "b", quantity_on_hand: 0 }
    ]);
    expect(summary).toEqual([
      { warehouseId: "a", items: 2, units: 11 },
      { warehouseId: "b", items: 0, units: 0 }
    ]);
  });
});

describe("almacén de piezas: errores de la base", () => {
  it("muestra los mensajes del RPC y oculta los internos", () => {
    const fallback = "No se pudo guardar";
    expect(warehouseErrorMessage(null, fallback)).toBe(fallback);
    expect(warehouseErrorMessage({ code: "23514", message: "No hay existencia suficiente: quedan 0 en el almacén" }, fallback))
      .toBe("No hay existencia suficiente: quedan 0 en el almacén");
    expect(warehouseErrorMessage({ code: "P0002", message: "La pieza no existe" }, fallback)).toBe("La pieza no existe");
    expect(warehouseErrorMessage({ code: "23505", message: 'duplicate key value violates unique constraint "warehouses_name_idx"' }, fallback))
      .toBe("Ya existe un almacén con ese nombre");
    expect(warehouseErrorMessage({ code: "42501", message: 'new row violates row-level security policy for table "warehouses"' }, fallback))
      .toBe("No tienes permiso para esta acción");
    expect(warehouseErrorMessage({ code: "42501", message: "Solo owner, admin o gerente puede cambiar un chasis ya asignado" }, fallback))
      .toBe("Solo owner, admin o gerente puede cambiar un chasis ya asignado");
    expect(warehouseErrorMessage({ code: "XX000", message: "internal detail" }, fallback)).toBe(fallback);
  });
});

describe("historial paginado del almacén", () => {
  it("lee la página de la URL y cae en la primera si el valor no sirve", () => {
    expect(parseMovementPage("3")).toBe(3);
    for (const value of [undefined, "", "0", "-2", "1.5", "abc", "1234567", ["2"]]) {
      expect(parseMovementPage(value)).toBe(1);
    }
  });

  it("solo acepta un identificador de pieza válido", () => {
    expect(parsePartFilter("E7011111-1111-4111-8111-111111111501")).toBe("e7011111-1111-4111-8111-111111111501");
    for (const value of [undefined, "", "pieza", "e7011111-1111-4111-8111", ["e7011111-1111-4111-8111-111111111501"]]) {
      expect(parsePartFilter(value)).toBeNull();
    }
  });

  it("cada página pide una fila de más para saber si hay movimientos anteriores", () => {
    expect(movementPageRange(1)).toEqual({ from: 0, to: MOVEMENTS_PAGE_SIZE });
    expect(movementPageRange(3)).toEqual({ from: 2 * MOVEMENTS_PAGE_SIZE, to: 3 * MOVEMENTS_PAGE_SIZE });
    const { from, to } = movementPageRange(2);
    expect(to - from + 1).toBe(MOVEMENTS_PAGE_SIZE + 1);
  });
});
