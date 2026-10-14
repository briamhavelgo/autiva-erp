import { describe, expect, it } from "vitest";
import {
  buildForeignPaymentPrefill,
  findPendingForeignPayments,
  type FinancePaymentRow
} from "@/lib/foreign-payments-609";

const foreignPayment: FinancePaymentRow = {
  id: "pay-1",
  date: "2026-10-02",
  amount: 50000,
  currency: "DOP",
  note: "Transferencia 4471",
  record_status: "active",
  payables: {
    description: "Publicidad octubre",
    suppliers: { name: "Acme Ads LLC", rnc: "US-TAX-1", country_code: "840", is_foreign: true }
  }
};

const localPayment: FinancePaymentRow = {
  ...foreignPayment,
  id: "pay-2",
  payables: {
    description: "Local",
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
    const noSupplier = { ...foreignPayment, id: "pay-4", payables: { description: "Sin proveedor", suppliers: null } };
    const noPayable = { ...foreignPayment, id: "pay-5", payables: null };
    expect(findPendingForeignPayments([localPayment, voided, noSupplier, noPayable], [])).toHaveLength(0);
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
