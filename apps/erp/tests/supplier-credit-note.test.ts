import { describe, expect, it } from "vitest";
import {
  creditNoteAvailable,
  creditNoteErrorMessage,
  creditNoteStatus,
  eligiblePayablesForCreditNote,
  parseCreditNoteApplication,
  parseDocumentKindParam,
  proposedApplicationAmount,
  supplierDocumentKind,
  supplierDocumentTotal,
  supplierNoteFormError
} from "@/lib/supplier-credit-note";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("supplierDocumentKind", () => {
  it("clasifica por el prefijo del NCF igual que la base", () => {
    expect(supplierDocumentKind("B0400000001")).toBe("credit_note");
    expect(supplierDocumentKind("E340000000001")).toBe("credit_note");
    expect(supplierDocumentKind("B0300000001")).toBe("debit_note");
    expect(supplierDocumentKind("E330000000001")).toBe("debit_note");
    expect(supplierDocumentKind("B0100000001")).toBe("invoice");
    expect(supplierDocumentKind("E310000000001")).toBe("invoice");
    expect(supplierDocumentKind(" b0400000001 ")).toBe("credit_note");
  });
});

describe("supplierDocumentTotal", () => {
  it("suma bienes, servicios, ITBIS, ISC, otros impuestos y propina sin errores de redondeo", () => {
    expect(supplierDocumentTotal({ amount_goods: "100.10", amount_services: 0.2, itbis_facturado: "18.05", isc: 0, other_taxes: "1.10", legal_tip: 0 })).toBe(119.45);
  });
});

describe("estado y saldo de la nota de crédito", () => {
  it("se calcula con lo aplicado", () => {
    expect(creditNoteStatus({ amount: 100, applied: 0, recordStatus: "active" })).toBe("new");
    expect(creditNoteStatus({ amount: 100, applied: 40, recordStatus: "active" })).toBe("partial");
    expect(creditNoteStatus({ amount: 100, applied: 100, recordStatus: "active" })).toBe("applied");
    expect(creditNoteStatus({ amount: 100, applied: 0, recordStatus: "voided" })).toBe("voided");
    expect(creditNoteAvailable(100, 40.1)).toBe(59.9);
    expect(creditNoteAvailable(100, 120)).toBe(0);
  });
});

describe("cuentas por pagar elegibles", () => {
  const payable = (id: string, supplier: string | null, currency: string, status: string, remaining: number) => ({ id, supplier_id: supplier, currency, status, remaining });

  it("solo abiertas, con saldo, del mismo proveedor y moneda", () => {
    const note = { supplier_id: "s1", currency: "DOP" };
    const list = [
      payable("a", "s1", "DOP", "open", 50),
      payable("b", "s2", "DOP", "open", 50),
      payable("c", "s1", "USD", "open", 50),
      payable("d", "s1", "DOP", "paid", 50),
      payable("e", "s1", "DOP", "open", 0)
    ];
    expect(eligiblePayablesForCreditNote(note, list).map((item) => item.id)).toEqual(["a"]);
  });

  it("propone lo menor entre el crédito y lo pendiente", () => {
    expect(proposedApplicationAmount(80, 50)).toBe(50);
    expect(proposedApplicationAmount(30, 50)).toBe(30);
  });
});

describe("parseCreditNoteApplication", () => {
  const valid = { payment_id: uuid(1), credit_note_id: uuid(2), payable_id: uuid(3), applied_on: "2026-12-07", amount: "25.50", note: " ajuste " };

  it("lee una aplicación válida", () => {
    expect(parseCreditNoteApplication(valid)).toEqual({
      ok: true,
      data: { paymentId: uuid(1), creditNoteId: uuid(2), payableId: uuid(3), appliedOn: "2026-12-07", amount: 25.5, note: "ajuste" }
    });
  });

  it("rechaza monto cero, más de dos decimales, fecha imposible e ids inválidos", () => {
    expect(parseCreditNoteApplication({ ...valid, amount: "" })).toEqual({ ok: false, error: "El monto a aplicar debe ser mayor que cero" });
    expect(parseCreditNoteApplication({ ...valid, amount: "10.005" })).toMatchObject({ ok: false });
    expect(parseCreditNoteApplication({ ...valid, applied_on: "2026-02-30" })).toEqual({ ok: false, error: "La fecha de aplicación no es válida" });
    expect(parseCreditNoteApplication({ ...valid, credit_note_id: "x" })).toEqual({ ok: false, error: "Nota de crédito inválida" });
    expect(parseCreditNoteApplication({ ...valid, payable_id: "" })).toEqual({ ok: false, error: "Elige la cuenta por pagar" });
  });
});

describe("supplierNoteFormError", () => {
  const base = { modifiedNcf: "B0100000001", supplierId: uuid(9), purchaseOrderId: null };

  it("no exige nada a una factura", () => {
    expect(supplierNoteFormError({ ...base, ncf: "B0100000002", modifiedNcf: "", supplierId: null })).toBeNull();
  });

  it("exige la factura que modifica en toda nota", () => {
    expect(supplierNoteFormError({ ...base, ncf: "B0400000001", modifiedNcf: "" })).toBe("La nota de crédito requiere el NCF de la factura que modifica");
    expect(supplierNoteFormError({ ...base, ncf: "B0300000001", modifiedNcf: "" })).toBe("La nota de débito requiere el NCF de la factura que modifica");
  });

  it("no acepta que la nota se modifique a sí misma", () => {
    expect(supplierNoteFormError({ ...base, ncf: "B0400000001", modifiedNcf: "B0400000001" })).toBe("El NCF modificado no puede ser el mismo de la nota");
  });

  it("la nota de crédito exige proveedor y no se liga a una orden de compra", () => {
    expect(supplierNoteFormError({ ...base, ncf: "B0400000001", supplierId: null })).toBe("La nota de crédito requiere un proveedor registrado: elige o crea el proveedor");
    expect(supplierNoteFormError({ ...base, ncf: "B0400000001", purchaseOrderId: uuid(5) })).toBe("La nota de crédito no se vincula a una orden de compra");
    expect(supplierNoteFormError({ ...base, ncf: "B0400000001" })).toBeNull();
  });

  it("la nota de débito puede registrarse sin proveedor vinculado", () => {
    expect(supplierNoteFormError({ ...base, ncf: "B0300000001", supplierId: null })).toBeNull();
  });
});

describe("parseDocumentKindParam", () => {
  it("solo acepta los tres tipos", () => {
    expect(parseDocumentKindParam("credit_note")).toBe("credit_note");
    expect(parseDocumentKindParam(["debit_note", "invoice"])).toBe("debit_note");
    expect(parseDocumentKindParam("otro")).toBeNull();
    expect(parseDocumentKindParam(undefined)).toBeNull();
  });
});

describe("creditNoteErrorMessage", () => {
  it("traduce los errores en inglés de la base y deja pasar los que ya vienen en español", () => {
    expect(creditNoteErrorMessage({ message: "The credit note is not active for this dealer" })).toBe("La nota de crédito no está activa");
    expect(creditNoteErrorMessage({ message: "Payable is not open for this dealer" })).toBe("La cuenta por pagar no está disponible");
    expect(creditNoteErrorMessage({ message: "La aplicación excede el saldo de la nota de crédito" })).toBe("La aplicación excede el saldo de la nota de crédito");
    expect(creditNoteErrorMessage(null, "falló")).toBe("falló");
  });
});
