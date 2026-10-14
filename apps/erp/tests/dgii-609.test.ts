import { describe, expect, it } from "vitest";
import { buildDgii609Text, Dgii609ValidationError, type Dgii609Payment } from "@/lib/dgii-609";

const basePayment: Dgii609Payment = {
  beneficiary_name: "Acme Ads LLC",
  beneficiary_type: 2,
  beneficiary_id: "US-TAX-12345",
  country_code: "840",
  service_type: 5,
  service_detail: 52,
  related_party: false,
  document_number: "INV-2026-014",
  document_date: "2026-09-18",
  currency: "DOP",
  exchange_rate: 1,
  amount: 1000,
  renta_presunta: 1000,
  isr_retained: 270,
  isr_retained_at: "2026-09-20"
};

describe("buildDgii609Text", () => {
  it("creates the official header and the 13 detail fields in order", () => {
    const result = buildDgii609Text({ issuerDocument: "999999992", period: "202609", payments: [basePayment] });
    const [header, detail] = result.text.trimEnd().split("\r\n");

    expect(header).toBe("609|999999992|202609|1");
    expect(detail?.split("|")).toEqual([
      "Acme Ads LLC", "2", "US-TAX-12345", "840", "5", "52", "0", "INV-2026-014", "20260918",
      "1000.00", "20260920", "1000.00", "270.00"
    ]);
  });

  it("serializes an individual provider without retention leaving the ISR date empty", () => {
    const result = buildDgii609Text({
      issuerDocument: "999999992",
      period: "202609",
      payments: [{ ...basePayment, beneficiary_type: 1, beneficiary_id: "P1234567", isr_retained: 0, renta_presunta: 0, isr_retained_at: null, related_party: true }]
    });
    const detail = result.text.split("\r\n")[1]?.split("|");

    expect(detail?.[1]).toBe("1");
    expect(detail?.[6]).toBe("1");
    expect(detail?.[10]).toBe("");
    expect(detail?.[12]).toBe("0.00");
  });

  it("converts USD amounts with the stored rate", () => {
    const result = buildDgii609Text({
      issuerDocument: "999999992",
      period: "202609",
      payments: [{ ...basePayment, currency: "USD", exchange_rate: 59.4415, amount: 100, renta_presunta: 100, isr_retained: 27 }]
    });
    const detail = result.text.split("\r\n")[1]?.split("|");

    expect(detail?.[9]).toBe("5944.15");
    expect(detail?.[11]).toBe("5944.15");
    expect(detail?.[12]).toBe("1604.92");
  });

  it("rejects a service detail that does not belong to the selected type", () => {
    expect(() => buildDgii609Text({
      issuerDocument: "999999992",
      period: "202609",
      payments: [{ ...basePayment, service_type: 6, service_detail: 52 }]
    })).toThrowError(/no corresponde al tipo de servicio/);
  });

  it("rejects an unknown country code, a retention without date and pipes in fields", () => {
    expect(() => buildDgii609Text({ issuerDocument: "999999992", period: "202609", payments: [{ ...basePayment, country_code: "999" }] }))
      .toThrowError(/país de destino inválido/);
    expect(() => buildDgii609Text({ issuerDocument: "999999992", period: "202609", payments: [{ ...basePayment, isr_retained_at: null }] }))
      .toThrowError(/fecha de retención del ISR/);
    expect(() => buildDgii609Text({ issuerDocument: "999999992", period: "202609", payments: [{ ...basePayment, beneficiary_name: "Acme | Ads" }] }))
      .toThrowError(Dgii609ValidationError);
  });

  it("requires a valid issuer document and at least one record", () => {
    expect(() => buildDgii609Text({ issuerDocument: "12345", period: "202609", payments: [basePayment] }))
      .toThrowError(/RNC de 9 dígitos o cédula de 11 dígitos/);
    expect(() => buildDgii609Text({ issuerDocument: "999999992", period: "202609", payments: [] }))
      .toThrowError(/No hay pagos al exterior/);
  });
});
