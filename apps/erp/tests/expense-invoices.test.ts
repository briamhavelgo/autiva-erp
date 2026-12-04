import { describe, expect, it } from "vitest";
import {
  EXPENSE_PAGE_SIZE,
  addDays,
  expenseInvoiceStatus,
  paginate,
  parseExpenseListParams,
  payableStatusKey,
  resolvePaymentTerms
} from "@/lib/expense-invoices";

describe("expenseInvoiceStatus", () => {
  it("una factura sin pagos está pendiente", () => {
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "open", amount: 1215, settled: 0 })).toBe("pending");
  });

  it("con pagos parciales muestra pago parcial", () => {
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "open", amount: 1215, settled: 600 })).toBe("partial");
  });

  it("pagada cuando la cuenta por pagar está pagada o lo aplicado cubre el total", () => {
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "paid", amount: 1215, settled: 1215 })).toBe("paid");
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "open", amount: 1215, settled: 1214.996 })).toBe("paid");
  });

  it("anulada si se anuló el comprobante o se canceló la cuenta por pagar", () => {
    expect(expenseInvoiceStatus({ recordStatus: "voided", payableStatus: "cancelled", amount: 1215, settled: 0 })).toBe("voided");
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "cancelled", amount: 1215, settled: 0 })).toBe("voided");
  });

  it("una factura de monto cero sin pagos no se da por pagada", () => {
    expect(expenseInvoiceStatus({ recordStatus: "active", payableStatus: "open", amount: 0, settled: 0 })).toBe("pending");
  });
});

describe("payableStatusKey", () => {
  it("traduce «open» a pendiente o pago parcial según lo aplicado", () => {
    expect(payableStatusKey("open", 0)).toBe("open");
    expect(payableStatusKey("open", 100)).toBe("partial");
    expect(payableStatusKey("paid", 100)).toBe("paid");
    expect(payableStatusKey("cancelled", 0)).toBe("cancelled");
  });
});

describe("addDays", () => {
  it("suma días sin depender de la zona horaria y cruza meses y años", () => {
    expect(addDays("2026-11-10", 30)).toBe("2026-12-10");
    expect(addDays("2026-12-20", 15)).toBe("2027-01-04");
    expect(addDays("2028-02-15", 15)).toBe("2028-03-01");
  });
});

describe("resolvePaymentTerms", () => {
  it("de contado vence el día del comprobante", () => {
    expect(resolvePaymentTerms("cash", "2026-11-10", "")).toEqual({ ok: true, paymentMode: "cash", dueDate: "2026-11-10" });
  });

  it("el crédito a N días vence N días después del comprobante", () => {
    expect(resolvePaymentTerms("30", "2026-11-10", "")).toEqual({ ok: true, paymentMode: "credit", dueDate: "2026-12-10" });
    expect(resolvePaymentTerms("60", "2026-11-10", "")).toEqual({ ok: true, paymentMode: "credit", dueDate: "2027-01-09" });
  });

  it("otra fecha exige una fecha válida que no sea anterior al comprobante", () => {
    expect(resolvePaymentTerms("custom", "2026-11-10", "2026-12-31")).toEqual({ ok: true, paymentMode: "credit", dueDate: "2026-12-31" });
    expect(resolvePaymentTerms("custom", "2026-11-10", "")).toEqual({ ok: false, error: "Indica la fecha de vencimiento" });
    expect(resolvePaymentTerms("custom", "2026-11-10", "2026-11-09")).toEqual({
      ok: false, error: "El vencimiento no puede ser anterior a la fecha del comprobante"
    });
  });

  it("rechaza una condición desconocida o una fecha de comprobante inválida", () => {
    expect(resolvePaymentTerms("", "2026-11-10", "")).toEqual({ ok: false, error: "Elige la condición de pago" });
    expect(resolvePaymentTerms("90", "2026-11-10", "")).toEqual({ ok: false, error: "Elige la condición de pago" });
    expect(resolvePaymentTerms("30", "2026-02-30", "")).toEqual({ ok: false, error: "La fecha del comprobante no es válida" });
  });
});

describe("parseExpenseListParams", () => {
  it("usa la primera página y ningún filtro por defecto", () => {
    expect(parseExpenseListParams({})).toEqual({ page: 1, status: null, supplier: null });
  });

  it("acepta página, estado y proveedor válidos", () => {
    const supplier = "b9707707-0000-4000-8000-000000000301";
    expect(parseExpenseListParams({ page: "3", status: "partial", supplier })).toEqual({ page: 3, status: "partial", supplier });
  });

  it("ignora valores inválidos", () => {
    expect(parseExpenseListParams({ page: "-2", status: "open", supplier: "no-es-uuid" })).toEqual({ page: 1, status: null, supplier: null });
    expect(parseExpenseListParams({ page: "abc" }).page).toBe(1);
  });

  it("toma el primer valor si se repite el parámetro", () => {
    expect(parseExpenseListParams({ status: ["paid", "pending"] }).status).toBe("paid");
  });
});

describe("paginate", () => {
  const rows = Array.from({ length: EXPENSE_PAGE_SIZE * 2 + 5 }, (_, index) => index + 1);

  it("muestra más de 50 facturas repartidas en páginas", () => {
    const first = paginate(rows, 1);
    expect(first.rows).toHaveLength(EXPENSE_PAGE_SIZE);
    expect(first.total).toBe(55);
    expect(first.totalPages).toBe(3);
    expect(paginate(rows, 3).rows).toEqual([51, 52, 53, 54, 55]);
  });

  it("acota la página fuera de rango", () => {
    expect(paginate(rows, 99).page).toBe(3);
    expect(paginate(rows, 0).page).toBe(1);
  });

  it("una lista vacía tiene una sola página", () => {
    expect(paginate([], 1)).toEqual({ rows: [], page: 1, totalPages: 1, total: 0 });
  });
});
