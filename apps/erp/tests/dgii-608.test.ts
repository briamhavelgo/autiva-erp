import { describe, expect, it } from "vitest";
import { buildDgii608Text, dgii608PeriodRange, Dgii608ValidationError, type Dgii608Cancellation } from "@/lib/dgii-608";

const baseCancellation: Dgii608Cancellation = {
  ncf: "B0100000001",
  issue_date: "2026-09-20",
  cancellation_type: 4
};

describe("buildDgii608Text", () => {
  it("creates the pipe-delimited header and the three official fields", () => {
    const result = buildDgii608Text({ issuerDocument: "999999992", period: "202609", cancellations: [baseCancellation] });
    const [header, detail] = result.text.trimEnd().split("\r\n");

    expect(header).toBe("608|999999992|202609|1");
    expect(result.recordCount).toBe(1);
    expect(detail).toBe("B0100000001|20260920|04");
  });

  it("zero-pads the cancellation type to two digits and orders rows by date", () => {
    const result = buildDgii608Text({
      issuerDocument: "999999992",
      period: "202609",
      cancellations: [
        { ncf: "B0100000002", issue_date: "2026-09-25", cancellation_type: 10 },
        { ncf: "B0100000001", issue_date: "2026-09-10", cancellation_type: 5 }
      ]
    });
    const rows = result.text.trimEnd().split("\r\n").slice(1);

    expect(rows[0]).toBe("B0100000001|20260910|05");
    expect(rows[1]).toBe("B0100000002|20260925|10");
  });

  it("excludes electronic receipts because their voiding runs through the e-CF service", () => {
    const result = buildDgii608Text({
      issuerDocument: "999999992",
      period: "202609",
      cancellations: [baseCancellation, { ncf: "E310000000001", issue_date: "2026-09-21", cancellation_type: 4 }]
    });

    expect(result.recordCount).toBe(1);
    expect(result.excludedEcf).toBe(1);
    expect(result.text).not.toContain("E310000000001");
  });

  it("explains the e-CF flow when only electronic receipts were voided", () => {
    expect(() => buildDgii608Text({
      issuerDocument: "999999992",
      period: "202609",
      cancellations: [{ ncf: "E310000000001", issue_date: "2026-09-21", cancellation_type: 4 }]
    })).toThrowError(/servicio de anulación/);
  });

  it("rejects an invalid cancellation type or NCF", () => {
    expect(() => buildDgii608Text({
      issuerDocument: "999999992",
      period: "202609",
      cancellations: [{ ...baseCancellation, cancellation_type: 11 }]
    })).toThrowError(Dgii608ValidationError);
    expect(() => buildDgii608Text({
      issuerDocument: "999999992",
      period: "202609",
      cancellations: [{ ...baseCancellation, ncf: "X0100000001" }]
    })).toThrowError(/NCF inválido/);
  });

  it("requires a valid issuer document and at least one record", () => {
    expect(() => buildDgii608Text({ issuerDocument: "12345", period: "202609", cancellations: [baseCancellation] }))
      .toThrowError(/RNC de 9 dígitos o cédula de 11 dígitos/);
    expect(() => buildDgii608Text({ issuerDocument: "999999992", period: "202609", cancellations: [] }))
      .toThrowError(/No hay comprobantes anulados/);
  });
});

describe("dgii608PeriodRange", () => {
  it("mide el período en hora de República Dominicana (UTC-4), no en UTC", () => {
    expect(dgii608PeriodRange("202609")).toEqual({
      start: "2026-09-01T04:00:00.000Z",
      end: "2026-10-01T04:00:00.000Z"
    });
  });

  it("deja dentro del mes una anulación hecha a las 8:00 p. m. del último día", () => {
    // 30 sep 2026 20:30 en Santo Domingo = 1 oct 2026 00:30 UTC.
    const cancelledAt = "2026-10-01T00:30:00.000Z";
    const september = dgii608PeriodRange("202609");
    const october = dgii608PeriodRange("202610");

    expect(cancelledAt >= september.start && cancelledAt < september.end).toBe(true);
    expect(cancelledAt >= october.start && cancelledAt < october.end).toBe(false);
  });

  it("deja fuera del mes una anulación hecha después de la medianoche local", () => {
    // 1 oct 2026 00:30 en Santo Domingo = 1 oct 2026 04:30 UTC.
    const cancelledAt = "2026-10-01T04:30:00.000Z";
    const september = dgii608PeriodRange("202609");

    expect(cancelledAt >= september.start && cancelledAt < september.end).toBe(false);
  });

  it("cierra diciembre en el 1 de enero del año siguiente y no se solapa con el mes contiguo", () => {
    const december = dgii608PeriodRange("202612");
    const january = dgii608PeriodRange("202701");

    expect(december.end).toBe("2027-01-01T04:00:00.000Z");
    expect(january.start).toBe(december.end);
  });

  it("rechaza un período inválido", () => {
    expect(() => dgii608PeriodRange("202613")).toThrowError(Dgii608ValidationError);
    expect(() => dgii608PeriodRange("2026-09")).toThrowError(Dgii608ValidationError);
  });
});
