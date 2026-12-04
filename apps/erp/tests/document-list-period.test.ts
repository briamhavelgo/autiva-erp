import { describe, expect, it } from "vitest";
import { parseListPeriod, recentListNotice } from "@/lib/document-list-period";

describe("parseListPeriod", () => {
  it("convierte un mes en su rango de fechas de emisión", () => {
    expect(parseListPeriod("2026-09")).toEqual({ period: "2026-09", from: "2026-09-01", to: "2026-10-01" });
  });

  it("cierra diciembre en el 1 de enero del año siguiente", () => {
    expect(parseListPeriod("2026-12")).toEqual({ period: "2026-12", from: "2026-12-01", to: "2027-01-01" });
  });

  it("toma el primer valor cuando el parámetro se repite", () => {
    expect(parseListPeriod(["2026-03", "2026-04"])?.period).toBe("2026-03");
  });

  it("rechaza lo que no es un mes válido", () => {
    for (const value of [undefined, "", "2026", "2026-13", "2026-00", "2026-9", "2026-09-01", "abcd-ef", "' or 1=1"]) {
      expect(parseListPeriod(value)).toBeNull();
    }
  });
});

describe("recentListNotice", () => {
  it("avisa cuando hay más facturas que las mostradas", () => {
    expect(recentListNotice(100, 250)).toBe("Se muestran las últimas 100 de 250 facturas. Filtra por período para ver las demás.");
  });

  it("no avisa cuando se muestra todo", () => {
    expect(recentListNotice(100, 100)).toBeNull();
    expect(recentListNotice(37, 37)).toBeNull();
  });
});
