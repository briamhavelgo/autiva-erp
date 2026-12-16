import { describe, expect, it } from "vitest";
import {
  CONDUCE_ACCESSORIES,
  CONDUCE_NOTICE,
  CONDUCE_OPERATIONS,
  CONDUCE_RISK_CLAUSE,
  conduceControlLines,
  conduceDateParts,
  conduceDateTime,
  conduceKm,
  conduceMarkedOperation,
  conduceObservations,
  conducePdfFileName,
  conduceReturnLines
} from "@/lib/conduce-pdf-data";

describe("formulario del conduce", () => {
  it("mantiene los diez accesorios y las cuatro operaciones del formulario original", () => {
    expect(CONDUCE_ACCESSORIES.flat()).toHaveLength(10);
    expect(CONDUCE_OPERATIONS.map((operation) => operation.label)).toEqual(["VENTA CONTADO", "VENTA CRÉDITO", "DEVOLUCIÓN", "OTROS"]);
  });

  it("incluye la advertencia y la cláusula de riesgos completas", () => {
    expect(CONDUCE_NOTICE[0]).toContain("no firme este conduce en caso de diferencia");
    expect(CONDUCE_RISK_CLAUSE).toContain("quedan a cargo del comprador los riesgos del mueble");
    expect(CONDUCE_RISK_CLAUSE).toContain("incluyendo los costos de cualquier litigo");
  });
});

describe("conduceMarkedOperation", () => {
  it("marca OTROS en pruebas de manejo y salidas externas", () => {
    expect(conduceMarkedOperation("test_drive")).toBe("other");
    expect(conduceMarkedOperation("external")).toBe("other");
  });

  it("marca OTROS en taller, pintura y traslado interno", () => {
    for (const reason of ["workshop", "paint", "internal_transfer"]) expect(conduceMarkedOperation(reason)).toBe("other");
  });

  it("deja sin marcar la entrega, que no dice si fue de contado o a crédito", () => {
    expect(conduceMarkedOperation("delivery")).toBeNull();
    expect(conduceMarkedOperation(null)).toBeNull();
  });
});

describe("fechas del conduce", () => {
  it("usa la hora de República Dominicana (UTC-4)", () => {
    // 01:30 UTC del 12 de diciembre sigue siendo 11 de diciembre a las 21:30 en Santo Domingo.
    expect(conduceDateParts("2026-12-12T01:30:00.000Z")).toEqual({ day: "11", month: "Diciembre", year: "2026" });
    expect(conduceDateTime("2026-12-12T01:30:00.000Z")).toContain("21:30");
  });

  it("devuelve vacío o guion ante fechas ausentes o inválidas", () => {
    expect(conduceDateParts(null)).toBeNull();
    expect(conduceDateParts("no-es-fecha")).toBeNull();
    expect(conduceDateTime(undefined)).toBe("-");
  });
});

describe("observaciones y control", () => {
  it("antepone el motivo a las notas", () => {
    expect(conduceObservations("test_drive", "  Cliente con licencia vigente ")).toBe("PRUEBA DE MANEJO. Cliente con licencia vigente");
    expect(conduceObservations("delivery", "")).toBe("ENTREGA");
  });

  it("resume chofer, licencia, kilometraje, combustible y regreso esperado", () => {
    const lines = conduceControlLines({
      driver_name: "Juan Pérez",
      driver_license: null,
      odometer_out: 12500,
      fuel_out: "half",
      expected_return_at: null
    });
    expect(Object.fromEntries(lines.map((line) => [line.label, line.value]))).toEqual({
      Chofer: "Juan Pérez",
      Licencia: "-",
      "Kilometraje de salida": conduceKm(12500),
      "Combustible de salida": "1/2",
      "Regreso esperado": "-"
    });
    expect(conduceKm(null)).toBe("-");
  });
});

describe("conducePdfFileName", () => {
  it("usa el número del conduce y limpia caracteres raros", () => {
    expect(conducePdfFileName("CD-2026-0007")).toBe("CONDUCE_CD-2026-0007.pdf");
    expect(conducePdfFileName("CD/2026 0007")).toBe("CONDUCE_CD_2026_0007.pdf");
    expect(conducePdfFileName("")).toBe("CONDUCE_SIN_NUMERO.pdf");
  });
});

describe("conduce de entrega de una venta", () => {
  it("toma contado o crédito de la venta", () => {
    expect(conduceMarkedOperation("delivery", "cash")).toBe("cash");
    expect(conduceMarkedOperation("delivery", "financed")).toBe("credit");
    expect(conduceMarkedOperation("delivery", null)).toBeNull();
    expect(conduceMarkedOperation("test_drive", "cash")).toBe("other");
  });

  it("imprime ubicación de salida y destino solo cuando se indicaron", () => {
    const lines = conduceControlLines({
      driver_name: null, driver_license: null, odometer_out: null, fuel_out: null, expected_return_at: null,
      from_location: "Patio principal", to_location: " Taller El Rápido "
    });
    const values = Object.fromEntries(lines.map((line) => [line.label, line.value]));
    expect(values["Ubicación de salida"]).toBe("Patio principal");
    expect(values["Destino"]).toBe("Taller El Rápido");
    const without = conduceControlLines({ driver_name: null, driver_license: null, odometer_out: null, fuel_out: null, expected_return_at: null, from_location: " ", to_location: null });
    expect(without.map((line) => line.label)).not.toContain("Destino");
    expect(without.map((line) => line.label)).not.toContain("Ubicación de salida");
  });

  it("agrega la condición al salir a las observaciones", () => {
    expect(conduceObservations("workshop", "Cambio de aceite", null, "  Rayón en la puerta ")).toBe("TALLER. Cambio de aceite Condición al salir: Rayón en la puerta");
    expect(conduceObservations("paint", null, null, "  ")).toBe("PINTURA");
  });

  it("imprime el regreso solo cuando el conduce fue devuelto", () => {
    const returned = {
      returned_at: "2026-12-16T15:45:00.000Z",
      odometer_out: 34500,
      odometer_in: 34560,
      fuel_in: "half",
      return_received_by: "Olga Owner",
      return_condition: "Sin novedades; regresa limpio y sin golpes",
      return_notes: "Regresó a Sede Principal"
    };
    const values = Object.fromEntries(conduceReturnLines(returned).map((line) => [line.label, line.value]));
    expect(values).toMatchObject({
      "Fecha y hora de regreso": conduceDateTime(returned.returned_at),
      "Kilometraje de regreso": "34,560 km (60 km recorridos)",
      "Combustible de regreso": "1/2",
      "Recibido por": "Olga Owner",
      "Condición al regresar": "Sin novedades; regresa limpio y sin golpes",
      "Notas de regreso": "Regresó a Sede Principal"
    });
    expect(conduceReturnLines({ ...returned, returned_at: null })).toEqual([]);
  });

  it("no imprime REGRESO en el conduce de una venta: la entrega autorizada cierra el conduce sin regreso físico", () => {
    // authorize_sale_delivery sella returned_at en el conduce de entrega de la venta.
    expect(conduceReturnLines({
      returned_at: "2026-12-16T15:45:00.000Z",
      odometer_out: 34500,
      odometer_in: 34560,
      fuel_in: "half",
      return_received_by: "Cliente",
      return_condition: "Entregado",
      return_notes: "Entregado al cliente (venta OV-00005)",
      sale_order_id: "order-5"
    })).toEqual([]);
  });

  it("agrega los datos reales de la entrega a las observaciones", () => {
    const text = conduceObservations("delivery", "Entrega de la venta OV-1", {
      odometer_km: 45210,
      keys_count: 2,
      accessories: "Gato y triángulo",
      vehicle_condition: "Rayón leve en el parachoques",
      documents_delivered: "Matrícula",
      pending_commitments: "Segunda llave"
    });
    expect(text).toContain("ENTREGA. Entrega de la venta OV-1");
    expect(text).toContain("Llaves entregadas: 2");
    expect(text).toContain("Accesorios: Gato y triángulo");
    expect(text).toContain("Documentos entregados: Matrícula");
    expect(text).toContain("Compromisos pendientes: Segunda llave");
  });

  it("omite accesorios y compromisos cuando están vacíos", () => {
    const text = conduceObservations("delivery", null, {
      odometer_km: 10, keys_count: 1, accessories: " ", vehicle_condition: "Bien", documents_delivered: "Matrícula", pending_commitments: null
    });
    expect(text).not.toContain("Accesorios");
    expect(text).not.toContain("Compromisos");
  });
});
