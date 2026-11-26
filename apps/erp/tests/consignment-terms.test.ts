import { describe, expect, it } from "vitest";
import { parseConsignmentTerms } from "../src/lib/consignment-terms";

function toForm(fields: Record<string, string>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}
const TODAY = "2026-11-11";

describe("parseConsignmentTerms", () => {
  it("acepta condiciones completas y normaliza", () => {
    const r = parseConsignmentTerms(
      toForm({
        owner_name: "  Juan Pérez ",
        owner_phone: "809-555-0100",
        received_at: "2026-11-05",
        agreed_amount: "950000.456",
        agreed_currency: "DOP",
        list_price: "1000000",
        commission_rate: "5",
        contract_ref: "CON-001",
        sell_by: "2026-12-31"
      }),
      TODAY
    );
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.terms).toMatchObject({
      owner_name: "Juan Pérez",
      received_at: "2026-11-05",
      agreed_amount: 950000.46,
      list_price: 1000000,
      commission_rate: 5,
      contract_ref: "CON-001"
    });
  });

  it("redondea los montos en centavos cuando el decimal cae en medio", () => {
    const r = parseConsignmentTerms(toForm({ owner_name: "Ana", agreed_amount: "1.005", list_price: "1.005" }), TODAY);
    expect(r).toMatchObject({ ok: true });
    if (!r.ok) return;
    expect(r.terms.agreed_amount).toBe(1.01);
    expect(r.terms.list_price).toBe(1.01);
  });

  it("usa la fecha de hoy, DOP y comisión 10 cuando se omiten", () => {
    const r = parseConsignmentTerms(toForm({ owner_name: "Ana" }), TODAY);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.terms).toMatchObject({ received_at: TODAY, agreed_currency: "DOP", commission_rate: 10, agreed_amount: null, list_price: null });
  });

  it("respeta una comisión de 0 y no la reemplaza por el valor por defecto", () => {
    const r = parseConsignmentTerms(toForm({ owner_name: "Ana", commission_rate: "0" }), TODAY);
    expect(r.ok && r.terms.commission_rate).toBe(0);
  });

  it.each([
    [{ owner_name: "" }, "propietario"],
    [{ owner_name: "Ana", received_at: "2026-13-40" }, "recepción"],
    [{ owner_name: "Ana", sell_by: "ayer" }, "límite"],
    [{ owner_name: "Ana", agreed_currency: "EUR" }, "moneda"],
    [{ owner_name: "Ana", commission_rate: "101" }, "comisión"],
    [{ owner_name: "Ana", commission_rate: "-1" }, "comisión"],
    [{ owner_name: "Ana", agreed_amount: "-5" }, "monto acordado"],
    [{ owner_name: "Ana", list_price: "abc" }, "precio"],
    [{ owner_name: "Ana", contract_ref: "x".repeat(121) }, "contrato"]
  ])("rechaza %j", (fields, fragment) => {
    const r = parseConsignmentTerms(toForm(fields), TODAY);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain(fragment);
  });
});
