import { describe, expect, it } from "vitest";
import {
  EXPIRY_WINDOW_DAYS,
  LOW_NUMBERS_THRESHOLD,
  buildFiscalSeriesAlerts,
  canEditFiscalSeries,
  daysUntil,
  fiscalSeriesErrorMessage,
  fiscalSeriesView,
  formatSeriesNumber,
  parseFiscalSeriesForm,
  type FiscalSeriesRow
} from "@/lib/fiscal-series";
import { buildDailyAlerts } from "@/lib/time-alerts";

const TODAY = "2026-12-01";

function row(overrides: Partial<FiscalSeriesRow> = {}): FiscalSeriesRow {
  return {
    id: "s1",
    ncfType: "B01",
    prefix: "B01",
    current: 0,
    enabled: true,
    rangeStart: null,
    rangeEnd: null,
    expiresAt: null,
    authorizationNumber: null,
    ...overrides
  };
}

describe("fiscalSeriesView", () => {
  it("una serie sin rango ni vencimiento está vigente y no cuenta cuántos quedan", () => {
    const view = fiscalSeriesView(row({ current: 152 }), TODAY);
    expect(view).toMatchObject({ nextNumber: 153, next: "B0100000153", remaining: null, daysToExpiry: null, status: "ok" });
  });

  it("con rango, cuenta los números que quedan desde el siguiente", () => {
    expect(fiscalSeriesView(row({ current: 99, rangeStart: 1, rangeEnd: 500 }), TODAY)).toMatchObject({ nextNumber: 100, remaining: 401, status: "ok" });
  });

  it("antes de usar el rango, el siguiente es el inicio del rango", () => {
    expect(fiscalSeriesView(row({ current: 0, rangeStart: 153, rangeEnd: 500 }), TODAY)).toMatchObject({ nextNumber: 153, remaining: 348 });
  });

  it("avisa cuando quedan pocos números", () => {
    const view = fiscalSeriesView(row({ current: 460, rangeStart: 1, rangeEnd: 500 }), TODAY);
    expect(view.remaining).toBe(40);
    expect(view.status).toBe("low");
    expect(fiscalSeriesView(row({ current: 500 - LOW_NUMBERS_THRESHOLD - 1, rangeStart: 1, rangeEnd: 500 }), TODAY).status).toBe("ok");
  });

  it("agotada cuando ya no queda ninguno", () => {
    expect(fiscalSeriesView(row({ current: 500, rangeStart: 1, rangeEnd: 500 }), TODAY)).toMatchObject({ remaining: 0, status: "exhausted" });
  });

  it("por vencer dentro de la ventana y vencida después de la fecha", () => {
    expect(fiscalSeriesView(row({ expiresAt: "2026-12-31" }), TODAY)).toMatchObject({ daysToExpiry: 30, status: "expiring" });
    expect(fiscalSeriesView(row({ expiresAt: "2027-01-02" }), TODAY).status).toBe("ok");
    expect(fiscalSeriesView(row({ expiresAt: "2026-11-30" }), TODAY)).toMatchObject({ daysToExpiry: -1, status: "expired" });
    expect(fiscalSeriesView(row({ expiresAt: TODAY }), TODAY).status).toBe("expiring");
  });

  it("la fecha de vencimiento inclusive: el último día todavía se puede emitir", () => {
    expect(fiscalSeriesView(row({ expiresAt: TODAY }), TODAY).daysToExpiry).toBe(0);
  });

  it("deshabilitada gana sobre el resto", () => {
    expect(fiscalSeriesView(row({ enabled: false, current: 500, rangeStart: 1, rangeEnd: 500 }), TODAY).status).toBe("disabled");
  });

  it("vencida gana sobre agotada", () => {
    expect(fiscalSeriesView(row({ current: 500, rangeStart: 1, rangeEnd: 500, expiresAt: "2026-01-01" }), TODAY).status).toBe("expired");
  });

  it("usa el tipo como prefijo si la serie no tiene prefijo", () => {
    expect(formatSeriesNumber("", "B02", 7)).toBe("B0200000007");
  });
});

describe("daysUntil", () => {
  it("cuenta días entre fechas y devuelve null con fechas inválidas", () => {
    expect(daysUntil("2026-12-01", "2026-12-25")).toBe(24);
    expect(daysUntil("2026-12-01", "2026-11-30")).toBe(-1);
    expect(daysUntil("2026-12-01", "no-es-fecha")).toBeNull();
  });
});

describe("canEditFiscalSeries", () => {
  it("solo propietario y administración", () => {
    expect(canEditFiscalSeries("owner")).toBe(true);
    expect(canEditFiscalSeries("admin")).toBe(true);
    for (const role of ["manager", "finance", "sales", "viewer", null, undefined]) expect(canEditFiscalSeries(role)).toBe(false);
  });

  it("permite al superadmin aunque su rol de dealer no sea owner o admin", () => {
    expect(canEditFiscalSeries("manager", true)).toBe(true);
    expect(canEditFiscalSeries("finance", true)).toBe(true);
    expect(canEditFiscalSeries("viewer", true)).toBe(true);
    expect(canEditFiscalSeries("manager", false)).toBe(false);
    expect(canEditFiscalSeries("finance", false)).toBe(false);
    expect(canEditFiscalSeries("viewer", false)).toBe(false);
  });
});

describe("buildFiscalSeriesAlerts", () => {
  it("no avisa si la serie está bien", () => {
    expect(buildFiscalSeriesAlerts([row({ current: 10, rangeStart: 1, rangeEnd: 500, expiresAt: "2027-12-31" })], TODAY)).toEqual([]);
  });

  it("avisa cuando quedan pocos números", () => {
    const alerts = buildFiscalSeriesAlerts([row({ current: 480, rangeStart: 1, rangeEnd: 500 })], TODAY);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "fiscal_series_low", subject: "B01", link: "/impuestos/serie-fiscal" });
    expect(alerts[0]?.body).toContain("Quedan 20 comprobantes");
  });

  it("avisa antes del vencimiento", () => {
    const alerts = buildFiscalSeriesAlerts([row({ expiresAt: "2026-12-10" })], TODAY);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "fiscal_series_expiring" });
    expect(alerts[0]?.body).toContain("9 días");
    expect(EXPIRY_WINDOW_DAYS).toBe(30);
  });

  it("avisa de las dos cosas a la vez si aplican", () => {
    const alerts = buildFiscalSeriesAlerts([row({ current: 495, rangeStart: 1, rangeEnd: 500, expiresAt: "2026-12-10" })], TODAY);
    expect(alerts.map((alert) => alert.type).sort()).toEqual(["fiscal_series_expiring", "fiscal_series_low"]);
  });

  it("una serie agotada o vencida avisa una sola vez con tono de bloqueo", () => {
    expect(buildFiscalSeriesAlerts([row({ current: 500, rangeStart: 1, rangeEnd: 500 })], TODAY).map((alert) => alert.type)).toEqual(["fiscal_series_exhausted"]);
    expect(buildFiscalSeriesAlerts([row({ expiresAt: "2026-11-01", current: 500, rangeStart: 1, rangeEnd: 500 })], TODAY).map((alert) => alert.type)).toEqual(["fiscal_series_expired"]);
  });

  it("una serie deshabilitada no avisa", () => {
    expect(buildFiscalSeriesAlerts([row({ enabled: false, current: 495, rangeStart: 1, rangeEnd: 500, expiresAt: "2026-12-05" })], TODAY)).toEqual([]);
  });

  it("los avisos diarios los incluyen con una clave por serie y día", () => {
    const alerts = buildDailyAlerts({
      date: TODAY,
      period: "202611",
      overdue: [],
      lowStock: { available: 10, threshold: 1 },
      aged: { count: 0, days: 90 },
      missingFiscal: [],
      fiscalSeries: [row({ id: "b1", current: 495, rangeStart: 1, rangeEnd: 500 }), row({ id: "b2", ncfType: "B02", prefix: "B02", expiresAt: "2026-12-05" })]
    });
    const keys = alerts.map((alert) => alert.dedupe_key);
    expect(keys).toContain("fiscal-series:fiscal_series_low:B01:2026-12-01");
    expect(keys).toContain("fiscal-series:fiscal_series_expiring:B02:2026-12-01");
  });
});

describe("parseFiscalSeriesForm", () => {
  const base = { range_start: "1", range_end: "500", expires_at: "2027-06-30", authorization_number: " AUT-1 ", next_number: "153", enabled: "on" };

  it("acepta un formulario completo", () => {
    expect(parseFiscalSeriesForm(base)).toEqual({
      ok: true,
      data: { rangeStart: 1, rangeEnd: 500, expiresAt: "2027-06-30", authorizationNumber: "AUT-1", nextNumber: 153, enabled: true }
    });
  });

  it("todo vacío limpia el rango, el vencimiento y la autorización", () => {
    expect(parseFiscalSeriesForm({ range_start: "", range_end: "", expires_at: "", authorization_number: "", next_number: "" })).toEqual({
      ok: true,
      data: { rangeStart: null, rangeEnd: null, expiresAt: null, authorizationNumber: null, nextNumber: null, enabled: false }
    });
  });

  it("el rango se da completo o vacío", () => {
    expect(parseFiscalSeriesForm({ ...base, range_end: "" })).toEqual({ ok: false, error: "Indica el rango completo (desde y hasta) o déjalo vacío" });
    expect(parseFiscalSeriesForm({ ...base, range_start: "", range_end: "10" })).toMatchObject({ ok: false });
  });

  it("rechaza un final de rango menor que el inicio y números mal escritos", () => {
    expect(parseFiscalSeriesForm({ ...base, range_start: "50", range_end: "10" })).toMatchObject({ ok: false, error: expect.stringContaining("final") });
    expect(parseFiscalSeriesForm({ ...base, range_end: "5oo" })).toMatchObject({ ok: false, error: expect.stringContaining("entero") });
    expect(parseFiscalSeriesForm({ ...base, range_end: "123456789" })).toMatchObject({ ok: false });
    expect(parseFiscalSeriesForm({ ...base, next_number: "0" })).toMatchObject({ ok: false, error: "El siguiente número debe ser mayor que cero" });
  });

  it("valida la fecha y el largo de la autorización", () => {
    expect(parseFiscalSeriesForm({ ...base, expires_at: "30/06/2027" })).toEqual({ ok: false, error: "El vencimiento no es una fecha válida" });
    expect(parseFiscalSeriesForm({ ...base, authorization_number: "x".repeat(61) })).toMatchObject({ ok: false });
  });
});

describe("fiscalSeriesErrorMessage", () => {
  it("muestra el mensaje de la base cuando es una validación y explica la falta de permiso", () => {
    expect(fiscalSeriesErrorMessage({ code: "22023", message: "El vencimiento no puede ser una fecha pasada" })).toBe("El vencimiento no puede ser una fecha pasada");
    expect(fiscalSeriesErrorMessage({ code: "42501", message: "x" })).toContain("Solo el propietario, administración o SuperAdmin");
    expect(fiscalSeriesErrorMessage({ code: "XX000", message: "detalle interno" })).toBe("No se pudo actualizar la serie fiscal");
    expect(fiscalSeriesErrorMessage(null)).toBe("No se pudo actualizar la serie fiscal");
  });
});
