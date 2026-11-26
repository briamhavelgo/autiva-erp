import { describe, expect, it } from "vitest";
import { agreementBenefitParts, crmAgreementHref, isSaleAgreementOverdue, saleAgreementTypeLabel, wasRescheduled } from "../src/lib/sale-agreements";

describe("saleAgreementTypeLabel", () => {
  it("traduce los tipos conocidos y cae en otro compromiso", () => {
    expect(saleAgreementTypeLabel("benefit")).toBe("Beneficio");
    expect(saleAgreementTypeLabel("review")).toBe("Revisión");
    expect(saleAgreementTypeLabel("gift")).toBe("Regalo");
    expect(saleAgreementTypeLabel("algo-nuevo")).toBe("Otro compromiso");
  });
});

describe("isSaleAgreementOverdue", () => {
  it("solo vence un pendiente con fecha anterior a hoy", () => {
    expect(isSaleAgreementOverdue("pending", "2026-11-12", "2026-11-13")).toBe(true);
    expect(isSaleAgreementOverdue("pending", "2026-11-13", "2026-11-13")).toBe(false);
    expect(isSaleAgreementOverdue("fulfilled", "2026-11-01", "2026-11-13")).toBe(false);
    expect(isSaleAgreementOverdue("cancelled", "2026-11-01", "2026-11-13")).toBe(false);
  });
});

describe("crmAgreementHref", () => {
  it("arma el enlace al acuerdo sin dobles barras", () => {
    expect(crmAgreementHref("https://crm.example.test/", "abc-123")).toBe("https://crm.example.test/agreements?agreement=abc-123");
    expect(crmAgreementHref("http://localhost:3001", "x y")).toBe("http://localhost:3001/agreements?agreement=x%20y");
  });
});

describe("detalle de un acuerdo en el ERP", () => {
  const formatDate = (date: string) => `<${date}>`;

  it("arma los datos del beneficio en orden y omite lo que no tiene", () => {
    expect(agreementBenefitParts({ benefit_quantity: 24, benefit_amount: 1200, benefit_km_limit: 5000, valid_until: "2027-12-20" }, formatDate)).toEqual([
      "Cantidad: 24", "Monto: RD$ 1,200.00", "Hasta 5,000 km", "Vigente hasta <2027-12-20>"
    ]);
    expect(agreementBenefitParts({ benefit_quantity: null, benefit_amount: null, benefit_km_limit: null, valid_until: null }, formatDate)).toEqual([]);
    expect(agreementBenefitParts({ benefit_quantity: 0, benefit_amount: 0, benefit_km_limit: null, valid_until: null }, formatDate)).toEqual(["Cantidad: 0", "Monto: RD$ 0.00"]);
  });

  it("detecta si el acuerdo se reprogramó", () => {
    expect(wasRescheduled({ original_committed_date: "2026-12-05", committed_date: "2026-12-12" })).toBe(true);
    expect(wasRescheduled({ original_committed_date: "2026-12-05", committed_date: "2026-12-05" })).toBe(false);
  });
});
