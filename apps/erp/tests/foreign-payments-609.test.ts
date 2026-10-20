import { describe, expect, it } from "vitest";
import {
  buildForeignPaymentPrefill,
  canMutateForeignServicePayment,
  findPendingForeignPayments,
  validateForeignPaymentCurrencyRate,
  type FinancePaymentRow
} from "@/lib/foreign-payments-609";
import { dateKeyInSantoDomingo } from "@/lib/tax-date";

const foreignPayment: FinancePaymentRow = {
  id: "pay-1",
  date: "2026-10-02",
  amount: 50000,
  currency: "DOP",
  note: "Transferencia 4471",
  record_status: "active",
  payables: {
    description: "Publicidad octubre",
    is_609_reportable: true,
    suppliers: { name: "Acme Ads LLC", rnc: "US-TAX-1", country_code: "840", is_foreign: true }
  }
};

const localPayment: FinancePaymentRow = {
  ...foreignPayment,
  id: "pay-2",
  payables: {
    description: "Local",
    is_609_reportable: false,
    suppliers: { name: "El Tanque Motors", rnc: "119017592", country_code: null, is_foreign: false }
  }
};

describe("findPendingForeignPayments", () => {
  it("lists active payments to non-resident suppliers without a linked 609", () => {
    const pending = findPendingForeignPayments([foreignPayment, localPayment], []);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({
      id: "pay-1",
      supplierName: "Acme Ads LLC",
      description: "Publicidad octubre",
      amount: 50000
    });
  });

  it("clears payments already covered by a 609 record", () => {
    expect(findPendingForeignPayments([foreignPayment], [{ payment_id: "pay-1" }])).toHaveLength(0);
  });

  it("ignores local suppliers, voided payments and payments without supplier", () => {
    const voided = { ...foreignPayment, id: "pay-3", record_status: "voided" };
    const noSupplier = { ...foreignPayment, id: "pay-4", payables: { description: "Sin proveedor", is_609_reportable: true, suppliers: null } };
    const noPayable = { ...foreignPayment, id: "pay-5", payables: null };
    expect(findPendingForeignPayments([localPayment, voided, noSupplier, noPayable], [])).toHaveLength(0);
  });

  it("ignores foreign goods payments that are not marked as reportable services", () => {
    const goodsPayment: FinancePaymentRow = {
      ...foreignPayment,
      id: "pay-goods",
      payables: {
        description: "Compra de repuestos",
        is_609_reportable: false,
        suppliers: { name: "Parts LLC", rnc: "US-TAX-2", country_code: "840", is_foreign: true }
      }
    };
    expect(findPendingForeignPayments([goodsPayment], [])).toHaveLength(0);
    expect(buildForeignPaymentPrefill(goodsPayment)).toBeNull();
  });
});

describe("buildForeignPaymentPrefill", () => {
  it("prefills the 609 form from the finance payment", () => {
    expect(buildForeignPaymentPrefill(foreignPayment)).toEqual({
      financePaymentId: "pay-1",
      beneficiaryName: "Acme Ads LLC",
      beneficiaryId: "US-TAX-1",
      countryCode: "840",
      documentNumber: "Transferencia 4471",
      documentDate: "2026-10-02",
      currency: "DOP",
      amount: 50000,
      isrRetainedAt: "2026-10-02",
      notes: "Publicidad octubre"
    });
  });

  it("falls back to the payable description and returns null for local suppliers", () => {
    const noNote = { ...foreignPayment, note: null };
    expect(buildForeignPaymentPrefill(noNote)?.documentNumber).toBe("Publicidad octubre");
    expect(buildForeignPaymentPrefill(localPayment)).toBeNull();
    expect(buildForeignPaymentPrefill({ ...foreignPayment, record_status: "voided" })).toBeNull();
  });
});

describe("validateForeignPaymentCurrencyRate", () => {
  it("rejects malformed currencies and non-positive or inconsistent rates", () => {
    expect(validateForeignPaymentCurrencyRate("EUR", 60)).toContain("DOP o USD");
    expect(validateForeignPaymentCurrencyRate("USD", 0)).toContain("mayor que cero");
    expect(validateForeignPaymentCurrencyRate("USD", Number.POSITIVE_INFINITY)).toContain("mayor que cero");
    expect(validateForeignPaymentCurrencyRate("DOP", 60)).toContain("DOP debe ser 1");
    expect(validateForeignPaymentCurrencyRate("DOP", 1)).toBeNull();
    expect(validateForeignPaymentCurrencyRate("USD", 60)).toBeNull();
  });
});

describe("canMutateForeignServicePayment", () => {
  it("allows changes before a B17 document is issued", () => {
    expect(canMutateForeignServicePayment(false)).toBe(true);
  });

  it("locks a 609 record after its linked B17 document is issued", () => {
    expect(canMutateForeignServicePayment(true)).toBe(false);
  });
});

describe("dateKeyInSantoDomingo", () => {
  it("uses the Dominican calendar day around the UTC boundary", () => {
    expect(dateKeyInSantoDomingo(new Date("2026-10-16T03:59:00.000Z"))).toBe("2026-10-15");
    expect(dateKeyInSantoDomingo(new Date("2026-10-16T04:00:00.000Z"))).toBe("2026-10-16");
  });
});
