import { describe, expect, it } from "vitest";
import {
  describeMovementOrigins,
  journalSourcesForMovement,
  movementOriginHref,
  sortMovementOrigins,
  summarizeMovementOrigin,
  type MovementOriginRow
} from "../src/lib/movement-origin";

const origin = (kind: string, extra: Partial<MovementOriginRow> = {}): MovementOriginRow => ({
  transaction_id: "tx-1",
  origin_kind: kind,
  origin_id: `${kind}-1`,
  payable_id: null,
  receivable_id: null,
  sale_order_id: null,
  vehicle_id: null,
  ...extra
});

const base = { originType: "automatic", transferGroupId: null, saleOrderId: null, category: null, origins: [] as MovementOriginRow[] };

describe("origen de un movimiento en la lista", () => {
  it("un pago de CxP enlaza a su cuenta por pagar", () => {
    expect(summarizeMovementOrigin({ ...base, origins: [origin("supplier_payment", { payable_id: "cxp-9" })] })).toEqual({
      label: "Pago de cuenta por pagar",
      href: "/finance/payables/cxp-9",
      manual: false
    });
  });

  it("con solicitud de pago y pago, manda el pago: es el documento que explica el movimiento", () => {
    const summary = summarizeMovementOrigin({
      ...base,
      origins: [origin("payment_request", { payable_id: "cxp-9" }), origin("supplier_payment", { payable_id: "cxp-9" })]
    });
    expect(summary.label).toBe("Pago de cuenta por pagar");
  });

  it("el vale de caja chica manda sobre el pago que formaliza", () => {
    const summary = summarizeMovementOrigin({
      ...base,
      origins: [origin("supplier_payment", { payable_id: "cxp-9" }), origin("petty_cash_disbursement", { payable_id: "cxp-9" })]
    });
    expect(summary).toEqual({ label: "Vale de caja chica", href: "/accounting/petty-cash", manual: false });
  });

  it("la inicial de una venta enlaza a la venta aunque no haya documento de pago", () => {
    expect(summarizeMovementOrigin({ ...base, saleOrderId: "venta-3", category: "Ventas" })).toEqual({
      label: "Venta",
      href: "/sales/venta-3",
      manual: false
    });
  });

  it("un cobro que cuelga de una venta se nombra como cobro de venta", () => {
    expect(summarizeMovementOrigin({ ...base, origins: [origin("payment", { sale_order_id: "venta-3" })] })).toEqual({
      label: "Cobro de venta",
      href: "/sales/venta-3",
      manual: false
    });
  });

  it("una pata de transferencia interna no pasa por manual", () => {
    expect(summarizeMovementOrigin({ ...base, originType: "transfer_leg", transferGroupId: "grupo-1" })).toEqual({
      label: "Transferencia interna",
      href: null,
      manual: false
    });
  });

  it.each([
    ["manual", "Registro manual"],
    ["legacy", "Registro manual"],
    ["audit_adjustment", "Ajuste de auditoría"]
  ])("un movimiento %s queda marcado como registrado por una persona", (originType, label) => {
    expect(summarizeMovementOrigin({ ...base, originType })).toEqual({ label, href: null, manual: true });
  });

  it("un automático sin documento enlazado dice su categoría, no «manual»", () => {
    expect(summarizeMovementOrigin({ ...base, category: " Costos de vehículo " })).toEqual({
      label: "Automático · Costos de vehículo",
      href: null,
      manual: false
    });
    expect(summarizeMovementOrigin(base).label).toBe("Automático");
  });

  it("ignora un tipo de origen que la app no conoce", () => {
    expect(sortMovementOrigins([origin("algo_nuevo")])).toEqual([]);
    expect(summarizeMovementOrigin({ ...base, origins: [origin("algo_nuevo")] }).label).toBe("Automático");
  });
});

describe("ruta del documento de origen", () => {
  it("no inventa ruta cuando el documento no trae su id", () => {
    expect(movementOriginHref(origin("supplier_payment"))).toBeNull();
    expect(movementOriginHref(origin("vehicle_cost"))).toBeNull();
  });

  it("anticipos y lotes no tienen pantalla propia", () => {
    expect(movementOriginHref(origin("supplier_advance"))).toBeNull();
    expect(movementOriginHref(origin("supplier_payment_batch"))).toBeNull();
  });

  it("el costo de un vehículo lleva a su ficha", () => {
    expect(movementOriginHref(origin("vehicle_cost", { vehicle_id: "veh-1" }))).toBe("/inventory/veh-1");
  });
});

describe("dónde está el asiento de un movimiento", () => {
  it("uno manual lleva su propio asiento", () => {
    expect(journalSourcesForMovement({ id: "tx-1", originType: "manual", transferGroupId: null, origins: [] })).toEqual([
      { sourceType: "manual_transaction", sourceId: "tx-1" }
    ]);
  });

  it("una transferencia interna comparte el asiento del grupo", () => {
    expect(journalSourcesForMovement({ id: "tx-1", originType: "transfer_leg", transferGroupId: "grupo-1", origins: [] })).toEqual([
      { sourceType: "transaction_transfer", sourceId: "grupo-1" }
    ]);
  });

  it("uno automático usa el asiento de su documento, no uno propio", () => {
    expect(journalSourcesForMovement({
      id: "tx-1",
      originType: "automatic",
      transferGroupId: null,
      origins: [origin("payment_request"), origin("supplier_payment", { origin_id: "pago-7" })]
    })).toEqual([{ sourceType: "payment_supplier", sourceId: "pago-7" }]);
  });

  it("uno automático sin documento enlazado no busca un asiento manual que no existe", () => {
    expect(journalSourcesForMovement({ id: "tx-1", originType: "automatic", transferGroupId: null, origins: [] })).toEqual([]);
  });
});

describe("detalle del origen en la ficha del movimiento", () => {
  it("un pago de CxP con factura muestra proveedor, concepto y los dos enlaces", () => {
    const [detail] = describeMovementOrigins([origin("supplier_payment", { payable_id: "cxp-9" })], {
      payables: new Map([["cxp-9", { description: "Servicio de grúa", supplier: "Grúas del Este", documentId: "doc-4", ncf: "B0100000801" }]])
    });
    expect(detail).toEqual({
      kind: "supplier_payment",
      title: "Pago de cuenta por pagar",
      description: "Grúas del Este · Servicio de grúa",
      links: [
        { href: "/finance/payables/cxp-9", label: "Ver cuenta por pagar" },
        { href: "/finance/expenses/doc-4", label: "Ver factura B0100000801" }
      ]
    });
  });

  it("sin datos de contexto conserva los enlaces por id", () => {
    const [detail] = describeMovementOrigins([origin("commission_payment", { sale_order_id: "venta-3" })]);
    expect(detail?.description).toBeNull();
    expect(detail?.links).toEqual([{ href: "/sales/venta-3", label: "Ver venta" }]);
  });

  it("la solicitud de pago muestra su número y no repite el enlace a la CxP", () => {
    const details = describeMovementOrigins(
      [origin("payment_request", { origin_id: "sol-1" })],
      { paymentRequests: new Map([["sol-1", "SP-00012"]]) }
    );
    expect(details[0]?.description).toBe("SP-00012");
    expect(details[0]?.links).toEqual([{ href: "/finance/payment-requests", label: "Ver solicitudes de pago" }]);
  });
});
