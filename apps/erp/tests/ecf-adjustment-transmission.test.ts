import { describe, expect, it } from "vitest";
import { Transformer } from "dgii-ecf";
import { buildEcfJson } from "@/lib/ecf";
import { buildAdjustmentEcfInput, getCreditNoteItbisIndicator, type AdjustmentInvoiceSource } from "@/lib/ecf-adjustment-transmission";

const invoice: AdjustmentInvoiceSource = {
  ncf: "E310000000042",
  ncf_type: "B01",
  issue_date: "2026-10-01",
  due_date: "2026-11-01",
  payment_condition: "credit",
  customer_name: "EMPRESA DEMO SRL"
};
const order = { exchange_rate: null };
const issuer = { rnc: "130862346", name: "AUTIVA SRL", address: "Santo Domingo" };
const customer = { name: "EMPRESA DEMO SRL", rnc: "131886759" };

function adjustment(overrides: Record<string, unknown> = {}) {
  return {
    ecf_type: "E34",
    modification_code: "1",
    reason: "Devolución total por cancelación de la venta",
    amount: 1000,
    itbis: 180,
    currency: "DOP",
    encf: "E340000000007",
    sequence_expires_at: "2026-12-31",
    ...overrides
  };
}

describe("buildAdjustmentEcfInput", () => {
  const noteDate = new Date("2026-10-27T12:00:00.000Z");

  it("incluye IndicadorNotaCredito 0 dentro de los 30 días, sin depender del motivo de modificación", () => {
    const input = buildAdjustmentEcfInput(adjustment(), invoice, order, issuer, customer, noteDate);

    expect(input.ecfType).toBe("34");
    expect(input.encf).toBe("E340000000007");
    expect(input.reference).toMatchObject({
      modifiedNcf: "E310000000042",
      modifiedDate: "2026-10-01",
      modificationCode: "1",
      creditNoteIndicator: "0"
    });
    expect(input.lines).toHaveLength(1);
    expect(input.lines[0]).toMatchObject({ qty: 1, unitPrice: 1000, amount: 1000, itbis: 180, itbisRate: 18, isExempt: false });
    expect(input.lines[0]!.description).toContain("Nota de crédito E34 a E310000000042");
  });

  it("marca que no se puede rebajar ITBIS cuando la nota excede 30 días", () => {
    const input = buildAdjustmentEcfInput(
      adjustment({ modification_code: "3", amount: 250, itbis: 0 }),
      { ...invoice, issue_date: "2026-09-26" }, order, issuer, customer, noteDate
    );

    expect(input.reference?.creditNoteIndicator).toBe("1");
    expect(input.reference?.modificationCode).toBe("3");
    expect(input.lines[0]).toMatchObject({ amount: 250, itbis: 0, isExempt: true });
  });

  it("rechaza rebajar ITBIS después de 30 días", () => {
    expect(() => buildAdjustmentEcfInput(
      adjustment({ modification_code: "3", amount: 250, itbis: 45 }),
      { ...invoice, issue_date: "2026-09-26" }, order, issuer, customer, noteDate
    )).toThrow("Una nota de crédito emitida después de 30 días no puede rebajar ITBIS.");
  });

  it("usa exactamente 30 días como límite para rebajar ITBIS", () => {
    expect(getCreditNoteItbisIndicator("2026-09-27", "2026-10-27")).toBe("0");
    expect(getCreditNoteItbisIndicator("2026-09-26", "2026-10-27")).toBe("1");
  });

  it("E33 no incluye IndicadorNotaCredito", () => {
    const input = buildAdjustmentEcfInput(
      adjustment({ ecf_type: "E33", modification_code: "3", amount: 300, itbis: 54, encf: "E330000000003" }),
      invoice, order, issuer, customer, noteDate
    );

    expect(input.ecfType).toBe("33");
    expect(input.reference?.creditNoteIndicator).toBeUndefined();
    expect(input.lines[0]!.description).toContain("Nota de débito E33");
  });

  it("corrección de texto emite montos en 0 y la línea queda exenta", () => {
    const input = buildAdjustmentEcfInput(
      adjustment({ modification_code: "2", amount: 0, itbis: 0 }),
      invoice, order, issuer, customer, noteDate
    );

    expect(input.lines[0]).toMatchObject({ unitPrice: 0, amount: 0, itbis: 0, itbisRate: 0, isExempt: true });
  });

  it("el XML e-CF incluye InformacionReferencia con el NCF modificado", () => {
    const input = buildAdjustmentEcfInput(adjustment(), invoice, order, issuer, customer, noteDate);
    const built = buildEcfJson({ ...input, signedAt: "01-10-2026 10:00:00" });
    const xml = new Transformer().json2xml(built.json);

    expect((built.json as any).ECF.Encabezado.IdDoc.TipoeCF).toBe("34");
    expect((built.json as any).ECF.Encabezado.IdDoc.IndicadorNotaCredito).toBe("0");
    expect(xml).toContain("<IndicadorNotaCredito>0</IndicadorNotaCredito>");
    expect(xml).toContain("<NCFModificado>E310000000042</NCFModificado>");
    expect(xml).toContain("<CodigoModificacion>1</CodigoModificacion>");
    expect(xml).toContain("<FechaNCFModificado>01-10-2026</FechaNCFModificado>");
  });
});
