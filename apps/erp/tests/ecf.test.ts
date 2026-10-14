import { describe, expect, it } from "vitest";
import { Transformer } from "dgii-ecf";
import { buildEcfJson, type EcfBuildResult, type EcfInvoiceInput } from "@/lib/ecf";

const base: EcfInvoiceInput = {
  encf: "E320000000001",
  ncfType: "B02",
  issueDate: "2026-10-14",
  dueDate: null,
  paymentCondition: "cash",
  currency: "DOP",
  exchangeRate: null,
  sequenceExpiresAt: "2026-12-31",
  issuer: { rnc: "130862346", name: "AUTIVA SRL", address: "Santo Domingo" },
  customer: { name: "CLIENTE PRUEBA", rnc: null },
  lines: [
    { description: "Vehículo", qty: 1, unitPrice: 1000, amount: 1000, itbis: 180, itbisRate: 18, isExempt: false },
    { description: "Primera Placa", qty: 1, unitPrice: 300, amount: 300, itbis: 0, itbisRate: 0, isExempt: true }
  ],
  signedAt: "14-10-2026 10:00:00"
};

const encabezado = (built: EcfBuildResult) => (built.json as any).ECF.Encabezado;

describe("buildEcfJson", () => {
  it("construye totales DOP con línea gravada y tasas exentas", () => {
    const built = buildEcfJson(base);
    const enc = encabezado(built);

    expect(enc.IdDoc.TipoeCF).toBe("32");
    expect(enc.IdDoc.eNCF).toBe("E320000000001");
    expect(enc.IdDoc.FechaVencimientoSecuencia).toBe("31-12-2026");
    expect(enc.IdDoc.IndicadorMontoGravado).toBe("1");
    expect(enc.IdDoc.TipoPago).toBe("1");
    expect(enc.Emisor.FechaEmision).toBe("14-10-2026");
    expect(enc.Totales).toMatchObject({
      MontoGravadoTotal: 1000,
      MontoGravadoI1: 1000,
      MontoExento: 300,
      ITBIS1: 18,
      TotalITBIS: 180,
      TotalITBIS1: 180,
      MontoTotal: 1480
    });

    const items = (built.json as any).ECF.DetallesItems.Item;
    expect(items).toHaveLength(2);
    expect(items[0].IndicadorFacturacion).toBe("1");
    expect(items[1].IndicadorFacturacion).toBe("4");
    expect(items[1].MontoItem).toBe(300);

    const pagina = (built.json as any).ECF.Paginacion.Pagina;
    expect(pagina.NoLineaHasta).toBe(2);
    expect(pagina.MontoSubtotalPagina).toBe(1480);

    expect(built.montoTotal).toBe(1480);
    expect(built.fechaFirma).toBe("14-10-2026 10:00:00");
  });

  it("convierte montos USD a DOP con la tasa de cambio", () => {
    const built = buildEcfJson({
      ...base,
      currency: "USD",
      exchangeRate: 60,
      lines: [{ description: "Vehículo", qty: 1, unitPrice: 100, amount: 100, itbis: 18, itbisRate: 18, isExempt: false }]
    });
    const totals = encabezado(built).Totales;
    expect(totals).toMatchObject({ MontoGravadoTotal: 6000, TotalITBIS: 1080, MontoTotal: 7080, MontoExento: 0 });
    expect(encabezado(built).IdDoc.IndicadorMontoGravado).toBe("0");
  });

  it("usa tipo 31 y tipo de pago crédito para B01 financiado", () => {
    const built = buildEcfJson({
      ...base,
      encf: "E310000000001",
      ncfType: "B01",
      paymentCondition: "credit",
      dueDate: "2026-11-14",
      customer: { name: "EMPRESA SA", rnc: "401506254" }
    });
    const enc = encabezado(built);
    expect(enc.IdDoc.TipoeCF).toBe("31");
    expect(enc.IdDoc.TipoPago).toBe("2");
    expect(enc.IdDoc.FechaLimitePago).toBe("14-11-2026");
    expect(enc.Comprador.RNCComprador).toBe("401506254");
  });

  it("rechaza e-NCF mal formado y USD sin tasa", () => {
    expect(() => buildEcfJson({ ...base, encf: "E32001" })).toThrow(/e-NCF inválido/);
    expect(() => buildEcfJson({ ...base, currency: "USD", exchangeRate: null })).toThrow("ERROR_TASA_CAMBIO_FALTANTE");
  });

  it("genera XML válido con Transformer", () => {
    const built = buildEcfJson(base);
    const xml = new Transformer().json2xml(built.json);
    expect(xml).toContain("<eNCF>E320000000001</eNCF>");
    expect(xml).toContain("<MontoTotal>1480</MontoTotal>");
    expect(xml).toContain("<FechaHoraFirma>14-10-2026 10:00:00</FechaHoraFirma>");
  });
});
