import { describe, expect, it } from "vitest";
import { crmAgreementHref, isSaleAgreementOverdue, saleAgreementTypeLabel } from "../src/lib/sale-agreements";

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
