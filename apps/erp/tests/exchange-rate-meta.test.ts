import { describe, expect, it } from "vitest";
import {
  EXCHANGE_RATE_SOURCES,
  describeExchangeRate,
  exchangeRateKindLabel,
  exchangeRateMetaIncomplete,
  exchangeRateSourceLabel,
  isExchangeRateSource,
  isIsoDate,
  resolveInvoiceExchangeRate,
  validateOrderExchangeRateMeta
} from "@/lib/exchange-rate-meta";

describe("exchangeRateKindLabel", () => {
  it("atribuye la tasa solo a la fuente elegida", () => {
    expect(exchangeRateKindLabel("banco_central")).toBe("Tasa Banco Central");
    expect(exchangeRateKindLabel("vehiculo")).toBe("Tasa del vehículo");
    expect(exchangeRateKindLabel("manual")).toBe("Tasa manual");
  });

  it("sin fuente válida no dice Banco Central", () => {
    expect(exchangeRateKindLabel("")).toBe("Tasa de cambio");
    expect(exchangeRateKindLabel(null)).toBe("Tasa de cambio");
    expect(exchangeRateKindLabel(undefined)).toBe("Tasa de cambio");
    expect(exchangeRateKindLabel("otra")).toBe("Tasa de cambio");
  });
});

describe("exchangeRateSourceLabel", () => {
  it("nombra cada fuente permitida", () => {
    expect(exchangeRateSourceLabel("banco_central")).toBe("Banco Central (BCRD)");
    expect(exchangeRateSourceLabel("vehiculo")).toBe("Tasa del vehículo (importación)");
    expect(exchangeRateSourceLabel("manual")).toBe("Manual (escrita por el usuario)");
  });

  it("las filas históricas sin fuente no inventan una", () => {
    expect(exchangeRateSourceLabel(null)).toBe("Sin fuente registrada");
    expect(exchangeRateSourceLabel(undefined)).toBe("Sin fuente registrada");
    expect(exchangeRateSourceLabel("otra")).toBe("Sin fuente registrada");
  });

  it("coincide con las fuentes que acepta la base de datos", () => {
    expect([...EXCHANGE_RATE_SOURCES]).toEqual(["banco_central", "vehiculo", "manual"]);
    expect(isExchangeRateSource("manual")).toBe(true);
    expect(isExchangeRateSource("Banco Central")).toBe(false);
  });
});

describe("isIsoDate", () => {
  it("acepta fechas reales y rechaza formatos o días inexistentes", () => {
    expect(isIsoDate("2026-12-10")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("10/12/2026")).toBe(false);
    expect(isIsoDate("")).toBe(false);
    expect(isIsoDate(null)).toBe(false);
  });
});

describe("validateOrderExchangeRateMeta", () => {
  const base = { saleCurrency: "USD", rate: 61.25, date: "2026-12-10", source: "banco_central", today: "2026-12-13" };

  it("en USD devuelve la fecha y la fuente confirmadas", () => {
    expect(validateOrderExchangeRateMeta(base)).toEqual({ ok: true, date: "2026-12-10", source: "banco_central" });
  });

  it("acepta la fecha de hoy", () => {
    expect(validateOrderExchangeRateMeta({ ...base, date: "2026-12-13" })).toMatchObject({ ok: true });
  });

  it("exige la fuente y la fecha", () => {
    expect(validateOrderExchangeRateMeta({ ...base, source: "" })).toEqual({
      ok: false,
      error: "Indica la fuente de la tasa de cambio: Banco Central, tasa del vehículo o manual."
    });
    expect(validateOrderExchangeRateMeta({ ...base, source: "inventada" })).toMatchObject({ ok: false });
    expect(validateOrderExchangeRateMeta({ ...base, date: "" })).toEqual({
      ok: false,
      error: "Indica la fecha a la que corresponde la tasa de cambio."
    });
    expect(validateOrderExchangeRateMeta({ ...base, date: "2026-02-30" })).toMatchObject({ ok: false });
  });

  it("rechaza una fecha futura y una tasa vacía", () => {
    expect(validateOrderExchangeRateMeta({ ...base, date: "2026-12-14" })).toEqual({
      ok: false,
      error: "La fecha de la tasa de cambio no puede ser futura."
    });
    expect(validateOrderExchangeRateMeta({ ...base, rate: 0 })).toEqual({ ok: false, error: "Tasa de cambio requerida para esta venta" });
    expect(validateOrderExchangeRateMeta({ ...base, rate: null })).toMatchObject({ ok: false });
  });

  it("fuera de USD no guarda fecha ni fuente", () => {
    expect(validateOrderExchangeRateMeta({ ...base, saleCurrency: "DOP" })).toEqual({ ok: true, date: null, source: null });
    expect(validateOrderExchangeRateMeta({ saleCurrency: "DOP", rate: 60.5, date: "", source: "", today: "2026-12-13" })).toEqual({ ok: true, date: null, source: null });
  });
});

describe("exchangeRateMetaIncomplete", () => {
  it("marca la orden con tasa pero sin fecha o sin fuente", () => {
    expect(exchangeRateMetaIncomplete({ rate: 60.5, date: null, source: null })).toBe(true);
    expect(exchangeRateMetaIncomplete({ rate: 60.5, date: "2026-12-10", source: null })).toBe(true);
    expect(exchangeRateMetaIncomplete({ rate: 60.5, date: null, source: "manual" })).toBe(true);
    expect(exchangeRateMetaIncomplete({ rate: "60.5000", date: "2026-12-10", source: "manual" })).toBe(false);
  });

  it("sin tasa no hay nada que completar", () => {
    expect(exchangeRateMetaIncomplete({ rate: null, date: null, source: null })).toBe(false);
  });
});

describe("describeExchangeRate", () => {
  it("resume tasa, fecha y fuente", () => {
    expect(describeExchangeRate({ rate: 61.25, date: "2026-12-10", source: "banco_central" }))
      .toBe("RD$ 61.2500 por USD · al 2026-12-10 · Fuente: Banco Central (BCRD)");
  });

  it("deja claro cuando faltan la fecha y la fuente", () => {
    expect(describeExchangeRate({ rate: 60.5, date: null, source: null }))
      .toBe("RD$ 60.5000 por USD · sin fecha registrada · Fuente: Sin fuente registrada");
    expect(describeExchangeRate({ rate: null, date: null, source: null })).toBe("Sin tasa registrada");
  });

  it("permite dar formato a la fecha", () => {
    expect(describeExchangeRate({ rate: 61.25, date: "2026-12-10", source: "manual" }, () => "10 dic 2026"))
      .toContain("al 10 dic 2026");
  });
});

describe("resolveInvoiceExchangeRate", () => {
  it("una factura nueva en USD usa su propia tasa, fecha y fuente", () => {
    expect(resolveInvoiceExchangeRate(
      { exchange_rate: "61.250000", exchange_rate_date: "2026-12-10", exchange_rate_source: "banco_central" },
      { exchange_rate: 99 },
      "USD"
    )).toEqual({ rate: 61.25, date: "2026-12-10", source: "banco_central", fromInvoice: true });
  });

  it("una factura anterior sin tasa propia usa la de la orden como referencia, sin fecha ni fuente", () => {
    expect(resolveInvoiceExchangeRate({ exchange_rate: null }, { exchange_rate: 60.5 }, "USD"))
      .toEqual({ rate: 60.5, date: null, source: null, fromInvoice: false });
  });

  it("sin tasa en ninguna parte no inventa una", () => {
    expect(resolveInvoiceExchangeRate({}, null, "USD")).toEqual({ rate: null, date: null, source: null, fromInvoice: false });
  });

  it("una factura en DOP no muestra tasa aunque la orden tenga la del CIF", () => {
    expect(resolveInvoiceExchangeRate({ exchange_rate: null }, { exchange_rate: 60.5 }, "DOP"))
      .toEqual({ rate: null, date: null, source: null, fromInvoice: false });
  });

  it("ignora una fuente que no es válida", () => {
    expect(resolveInvoiceExchangeRate({ exchange_rate: 61, exchange_rate_date: "2026-12-10", exchange_rate_source: "otra" }, null, "USD").source).toBeNull();
  });
});
