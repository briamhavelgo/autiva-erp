import { describe, expect, it } from "vitest";
import {
  ISR_RETENTION_TYPES,
  documentsForPayable,
  isrRetentionLabel,
  parseSupplierPayment,
  resolvePaymentSource,
  supplierPaymentErrorMessage
} from "@/lib/supplier-payment";

const PAYMENT_ID = "b9a0a0a0-0000-4000-8000-000000000601";
const PAYABLE_ID = "b9a0a0a0-0000-4000-8000-000000000401";
const DOCUMENT_ID = "b9a0a0a0-0000-4000-8000-000000000501";
const BANK_ID = "b9a0a0a0-0000-4000-8000-000000000201";
const CASH_ID = "b9a0a0a0-0000-4000-8000-000000000211";

function form(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    payment_id: PAYMENT_ID,
    payable_id: PAYABLE_ID,
    document_id: "__none",
    paid_at: "2026-12-02",
    amount: "500",
    payment_form: "2",
    transfer_kind: "transfer",
    bank_account_id: BANK_ID,
    exchange_rate: "1",
    itbis_retained: "0",
    isr_retained: "0",
    isr_retention_type: "",
    reference: "",
    note: "",
    ...overrides
  };
}

describe("resolvePaymentSource", () => {
  it("el efectivo sale de una caja", () => {
    expect(resolvePaymentSource({ paymentForm: 1, transferKind: null, bankAccountId: null, cashBoxId: CASH_ID })).toEqual({
      ok: true, method: "cash", bankAccountId: null, cashBoxId: CASH_ID
    });
    expect(resolvePaymentSource({ paymentForm: 1, transferKind: null, bankAccountId: BANK_ID, cashBoxId: null })).toEqual({
      ok: false, error: "Selecciona la caja de donde sale el efectivo"
    });
  });

  it("cheque y transferencia salen de una cuenta bancaria", () => {
    expect(resolvePaymentSource({ paymentForm: 2, transferKind: "check", bankAccountId: BANK_ID, cashBoxId: null })).toEqual({
      ok: true, method: "check", bankAccountId: BANK_ID, cashBoxId: null
    });
    expect(resolvePaymentSource({ paymentForm: 2, transferKind: "transfer", bankAccountId: BANK_ID, cashBoxId: null })).toMatchObject({ method: "transfer" });
    expect(resolvePaymentSource({ paymentForm: 2, transferKind: null, bankAccountId: BANK_ID, cashBoxId: CASH_ID })).toMatchObject({ method: "transfer", cashBoxId: null });
    expect(resolvePaymentSource({ paymentForm: 2, transferKind: "check", bankAccountId: null, cashBoxId: null })).toEqual({
      ok: false, error: "Selecciona la cuenta bancaria de donde sale el pago"
    });
  });

  it("la tarjeta también sale de una cuenta bancaria", () => {
    expect(resolvePaymentSource({ paymentForm: 3, transferKind: null, bankAccountId: BANK_ID, cashBoxId: null })).toMatchObject({ method: "card", bankAccountId: BANK_ID });
    expect(resolvePaymentSource({ paymentForm: 3, transferKind: null, bankAccountId: null, cashBoxId: null })).toMatchObject({ ok: false });
  });

  it("crédito, permuta, nota de crédito y mixto no mueven dinero de una cuenta", () => {
    for (const [form, method] of [[4, "credit"], [5, "barter"], [6, "credit_note"], [7, "mixed"]] as const) {
      expect(resolvePaymentSource({ paymentForm: form, transferKind: null, bankAccountId: BANK_ID, cashBoxId: CASH_ID })).toEqual({
        ok: true, method, bankAccountId: null, cashBoxId: null
      });
    }
  });

  it("rechaza una forma de pago desconocida", () => {
    expect(resolvePaymentSource({ paymentForm: 9, transferKind: null, bankAccountId: null, cashBoxId: null })).toEqual({ ok: false, error: "Elige la forma de pago" });
  });
});

describe("parseSupplierPayment", () => {
  it("el cheque exige su número; la transferencia no", () => {
    expect(parseSupplierPayment(form({ transfer_kind: "check" }), "DOP")).toEqual({ ok: false, error: "Indica el número del cheque" });
    expect(parseSupplierPayment(form({ transfer_kind: "check", reference: "   " }), "DOP")).toEqual({ ok: false, error: "Indica el número del cheque" });
    const check = parseSupplierPayment(form({ transfer_kind: "check", reference: " 1045 " }), "DOP");
    expect(check.ok && check.data.method).toBe("check");
    expect(check.ok && check.data.reference).toBe("1045");
    expect(parseSupplierPayment(form({ transfer_kind: "transfer" }), "DOP").ok).toBe(true);
  });

  it("acepta una transferencia con su cuenta bancaria y su referencia", () => {
    const result = parseSupplierPayment(form({ reference: " TRF-001 " }), "DOP");
    expect(result).toEqual({
      ok: true,
      data: {
        paymentId: PAYMENT_ID,
        payableId: PAYABLE_ID,
        documentId: null,
        paidAt: "2026-12-02",
        amount: 500,
        paymentForm: 2,
        method: "transfer",
        bankAccountId: BANK_ID,
        cashBoxId: null,
        exchangeRate: 1,
        itbisRetained: 0,
        isrRetentionType: null,
        isrRetained: 0,
        reference: "TRF-001",
        note: null
      }
    });
  });

  it("con factura 606 acepta retenciones y exige la tasa del documento", () => {
    const ok = parseSupplierPayment(form({ document_id: DOCUMENT_ID, itbis_retained: "90", isr_retained: "10", isr_retention_type: "2" }), "DOP");
    expect(ok).toMatchObject({ ok: true, data: { documentId: DOCUMENT_ID, itbisRetained: 90, isrRetained: 10, isrRetentionType: 2 } });
    expect(parseSupplierPayment(form({ document_id: DOCUMENT_ID, exchange_rate: "0" }), "DOP")).toEqual({
      ok: false, error: "Indica una tasa de cambio válida para el documento 606"
    });
  });

  it("sin factura 606 no admite retenciones", () => {
    expect(parseSupplierPayment(form({ itbis_retained: "10" }), "DOP")).toEqual({ ok: false, error: "Vincula una factura 606 para registrar retenciones" });
  });

  it("el ISR retenido pide su tipo", () => {
    expect(parseSupplierPayment(form({ document_id: DOCUMENT_ID, isr_retained: "10" }), "DOP")).toEqual({ ok: false, error: "Selecciona el tipo de retención de ISR" });
  });

  it("un pago en dólares sin factura exige la tasa", () => {
    expect(parseSupplierPayment(form({ exchange_rate: "" }), "USD")).toEqual({
      ok: false, error: "Indica la tasa de cambio del pago en dólares: el asiento la usa"
    });
    expect(parseSupplierPayment(form({ exchange_rate: "58.5" }), "USD")).toMatchObject({ ok: true, data: { exchangeRate: 58.5 } });
  });

  it("exige el origen del dinero según la forma de pago", () => {
    expect(parseSupplierPayment(form({ bank_account_id: "" }), "DOP")).toEqual({ ok: false, error: "Selecciona la cuenta bancaria de donde sale el pago" });
    expect(parseSupplierPayment(form({ payment_form: "1", bank_account_id: "" }), "DOP")).toEqual({ ok: false, error: "Selecciona la caja de donde sale el efectivo" });
    expect(parseSupplierPayment(form({ payment_form: "1", bank_account_id: "", cash_box_id: CASH_ID }), "DOP")).toMatchObject({ ok: true, data: { method: "cash", cashBoxId: CASH_ID } });
  });

  it("rechaza fechas, montos y referencias inválidos", () => {
    expect(parseSupplierPayment(form({ paid_at: "2026-02-30" }), "DOP")).toMatchObject({ ok: false, error: "La fecha de pago no es válida" });
    expect(parseSupplierPayment(form({ amount: "0" }), "DOP")).toMatchObject({ ok: false, error: "El monto pagado debe ser mayor que cero" });
    expect(parseSupplierPayment(form({ reference: "x".repeat(81) }), "DOP")).toMatchObject({ ok: false });
    expect(parseSupplierPayment(form({ payable_id: "no-es-uuid" }), "DOP")).toMatchObject({ ok: false });
  });
});

describe("isrRetentionLabel", () => {
  it("muestra el nombre del tipo de retención y un guion si no hay", () => {
    expect(isrRetentionLabel(2)).toBe("02 · Honorarios por servicios");
    expect(isrRetentionLabel(null)).toBe("-");
    expect(ISR_RETENTION_TYPES.map((type) => type.value)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("supplierPaymentErrorMessage", () => {
  it("traduce los mensajes de la base que el usuario debe entender", () => {
    expect(supplierPaymentErrorMessage({ message: "The cash box does not have enough balance for this payment" })).toBe("La caja no tiene saldo suficiente para este pago");
    expect(supplierPaymentErrorMessage({ message: "The bank account currency does not match the payable" })).toContain("moneda de la cuenta bancaria");
    expect(supplierPaymentErrorMessage({ message: "Payment exceeds the remaining payable balance" })).toContain("supera el saldo pendiente");
    expect(supplierPaymentErrorMessage({ message: "Supplier invoice must be paid from its own payable" })).toContain("propia cuenta por pagar");
    expect(supplierPaymentErrorMessage({ message: "This payable belongs to a different supplier invoice" })).toContain("es de otra factura");
    expect(supplierPaymentErrorMessage({ message: "Payment exceeds the supplier invoice total" })).toContain("queda por pagar de la factura 606");
    const duplicate = { code: "23505", message: "duplicate key value violates unique constraint \"transactions_bank_check_number_unique\"" };
    expect(supplierPaymentErrorMessage(duplicate)).toBe("Ese número de cheque ya existe en esta cuenta bancaria (un cheque anulado conserva su número). Usa otro número.");
    expect(supplierPaymentErrorMessage(duplicate, { checkNumber: " 1045 " })).toContain("El cheque N.º 1045 ya existe en esta cuenta bancaria");
    expect(supplierPaymentErrorMessage({ message: "algo inesperado" })).toBe("algo inesperado");
    expect(supplierPaymentErrorMessage(null)).toBe("No se pudo registrar el pago");
  });
});

describe("documentsForPayable", () => {
  const documents = [
    { id: "doc-propia", supplier_id: "prov-1", currency: "DOP", ncf: "B0100000001" },
    { id: "doc-sin-cuenta", supplier_id: "prov-1", currency: "DOP", ncf: "B0100000002" },
    { id: "doc-dolares", supplier_id: "prov-1", currency: "USD", ncf: "B0100000003" },
    { id: "doc-otro-proveedor", supplier_id: "prov-2", currency: "DOP", ncf: "B0100000004" }
  ];
  const conCuentaPropia = new Set(["doc-propia"]);

  it("una cuenta enlazada a una factura ofrece solo esa factura", () => {
    const options = documentsForPayable(documents, { supplier_id: "prov-1", currency: "DOP", supplier_tax_document_id: "doc-propia" }, conCuentaPropia);
    expect(options.map((document) => document.id)).toEqual(["doc-propia"]);
  });

  it("una cuenta manual no ofrece facturas que ya tienen su propia cuenta por pagar", () => {
    const options = documentsForPayable(documents, { supplier_id: "prov-1", currency: "DOP", supplier_tax_document_id: null }, conCuentaPropia);
    expect(options.map((document) => document.id)).toEqual(["doc-sin-cuenta"]);
  });

  it("respeta el proveedor y la moneda de la cuenta", () => {
    expect(documentsForPayable(documents, { supplier_id: "prov-1", currency: "USD", supplier_tax_document_id: null }, new Set()).map((document) => document.id)).toEqual(["doc-dolares"]);
    expect(documentsForPayable(documents, { supplier_id: "prov-2", currency: "DOP", supplier_tax_document_id: null }, new Set()).map((document) => document.id)).toEqual(["doc-otro-proveedor"]);
  });

  it("una cuenta sin proveedor no ofrece facturas", () => {
    expect(documentsForPayable(documents, { supplier_id: null, currency: "DOP", supplier_tax_document_id: null }, new Set())).toEqual([]);
  });
});
