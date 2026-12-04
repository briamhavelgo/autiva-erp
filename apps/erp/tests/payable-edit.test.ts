import { describe, expect, it } from "vitest";
import { payableEditability, payableErrorMessage, payableLockedLabel } from "@/lib/payable-edit";

describe("payableEditability", () => {
  it("permite editar una cuenta manual, abierta y sin pagos", () => {
    expect(payableEditability({ status: "open", paid: 0, supplierTaxDocumentId: null })).toEqual({ editable: true });
  });

  it("no permite editar una cuenta que nació de una factura", () => {
    expect(payableEditability({ status: "open", paid: 0, supplierTaxDocumentId: "doc" })).toEqual({ editable: false, reason: "invoice" });
  });

  it("no permite editar una cuenta pagada o cancelada", () => {
    expect(payableEditability({ status: "paid", paid: 100, supplierTaxDocumentId: null })).toEqual({ editable: false, reason: "status" });
    expect(payableEditability({ status: "cancelled", paid: 0, supplierTaxDocumentId: null })).toEqual({ editable: false, reason: "status" });
  });

  it("no permite editar una cuenta con pagos aplicados", () => {
    expect(payableEditability({ status: "open", paid: 25.5, supplierTaxDocumentId: null })).toEqual({ editable: false, reason: "payments" });
  });

  it("ignora diferencias menores a un centavo", () => {
    expect(payableEditability({ status: "open", paid: 0.001, supplierTaxDocumentId: null })).toEqual({ editable: true });
  });
});

describe("payableErrorMessage", () => {
  it("traduce los mensajes de la base", () => {
    expect(payableErrorMessage({ message: "A payable with active payments cannot be edited" })).toContain("pagos activos");
    expect(payableErrorMessage({ message: "A payable created from a supplier invoice is managed from the invoice" })).toContain("anulando la factura");
    expect(payableErrorMessage({ message: "Only an open payable can be cancelled" })).toContain("abierta");
    expect(payableErrorMessage({ message: "A payable reported in the 609 needs a non-resident supplier" })).toContain("609");
    expect(payableErrorMessage({ message: "A void reason of at least five characters is required" })).toContain("cinco caracteres");
  });

  it("devuelve el texto de reserva cuando no hay mensaje", () => {
    expect(payableErrorMessage(null)).toBe("No se pudo completar la operación");
    expect(payableErrorMessage({ message: "" }, "Falló")).toBe("Falló");
  });
});

describe("payableLockedLabel", () => {
  it("nombra el motivo del bloqueo", () => {
    expect(payableLockedLabel("invoice")).toBe("Desde factura");
    expect(payableLockedLabel("payments")).toBe("Con pagos");
    expect(payableLockedLabel("status")).toBe("Cerrada");
  });
});
