import { describe, expect, it } from "vitest";
import { buildSaleDocumentVariables, saleDeliveryVariables, saleOperationTypeLabel } from "@/lib/sale-document-data";

const delivery = {
  delivered_at: "2026-12-11T15:00:00.000Z",
  odometer_km: 45210,
  received_by: " Soraini Martínez ",
  vehicle_condition: "Rayón leve en el parachoques",
  accessories: "Gato y triángulo",
  keys_count: 2,
  documents_delivered: "Matrícula y copia de la factura",
  pending_commitments: null
};

describe("saleOperationTypeLabel", () => {
  it("traduce contado y crédito", () => {
    expect(saleOperationTypeLabel("cash")).toBe("Venta contado");
    expect(saleOperationTypeLabel("financed")).toBe("Venta crédito");
    expect(saleOperationTypeLabel("otro")).toBe("");
    expect(saleOperationTypeLabel(null)).toBe("");
  });
});

describe("saleDeliveryVariables", () => {
  it("sin registro de entrega solo trae el tipo de operación", () => {
    expect(saleDeliveryVariables("cash", null)).toEqual({ operation_type: "Venta contado" });
    expect(saleDeliveryVariables(null, undefined)).toEqual({});
  });

  it("con la entrega registrada trae kilometraje, llaves, accesorios y observaciones", () => {
    const vars = saleDeliveryVariables("financed", delivery);
    expect(vars.operation_type).toBe("Venta crédito");
    expect(vars.delivery_keys_count).toBe("2");
    expect(vars.delivery_received_by).toBe("Soraini Martínez");
    expect(vars.delivery_accessories).toBe("Gato y triángulo");
    expect(vars.delivery_odometer).toContain("km");
    expect(vars.delivery_notes).toBe("Estado del vehículo: Rayón leve en el parachoques. Accesorios: Gato y triángulo. Llaves entregadas: 2.");
    expect(vars).not.toHaveProperty("delivery_pending_commitments");
  });
});

describe("buildSaleDocumentVariables con entrega", () => {
  const base = {
    order: { order_no: "OV-1", sale_currency: "DOP", sale_price: 1000, down_payment: 0, financed_amount: 0, total: 1000, sale_type: "cash" },
    chargeableFeesTotal: 0,
    dealer: { name: "Dealer" },
    customer: { full_name: "Cliente" },
    vehicle: null
  };

  it("completa operation_type y delivery_notes sin tocar delivery_date", () => {
    const vars = buildSaleDocumentVariables({ ...base, delivery });
    expect(vars.operation_type).toBe("Venta contado");
    expect(vars.delivery_notes).toContain("Llaves entregadas: 2");
    expect(vars.delivery_date).toBe("");
  });

  it("sin entrega no fija delivery_notes: sigue siendo un campo manual", () => {
    const vars = buildSaleDocumentVariables(base);
    expect(vars).not.toHaveProperty("delivery_notes");
  });

  it("un campo manual no pisa lo que viene de la venta, pero sí llena lo que falta", () => {
    const vars = buildSaleDocumentVariables({ ...base, extras: { operation_type: "Otros", delivery_notes: "Nota manual" } });
    expect(vars.operation_type).toBe("Venta contado");
    expect(vars.delivery_notes).toBe("Nota manual");
  });
});
