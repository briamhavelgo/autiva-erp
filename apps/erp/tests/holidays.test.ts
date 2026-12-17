import { describe, expect, it } from "vitest";
import { holidayDates, holidayYears, isRealIsoDate, missingHolidayYears, parseHolidayInput } from "@/lib/holidays";

const ROWS = [{ date: "2026-12-25" }, { date: "2027-01-04" }, { date: "2027-01-25" }];

describe("calendario de feriados", () => {
  it("junta las fechas para el cálculo de días hábiles", () => {
    expect(holidayDates(ROWS)).toEqual(new Set(["2026-12-25", "2027-01-04", "2027-01-25"]));
    expect(holidayDates([])).toEqual(new Set());
  });

  it("avisa de los años sin ningún feriado cargado", () => {
    const dates = holidayDates(ROWS);
    expect(missingHolidayYears(dates, [2026, 2027])).toEqual([]);
    expect(missingHolidayYears(dates, [2028, 2026, 2028])).toEqual([2028]);
    expect(missingHolidayYears(new Set(), [2027, 2026])).toEqual([2026, 2027]);
  });

  it("lista los años cargados, del más reciente al más antiguo", () => {
    expect(holidayYears(ROWS)).toEqual([2027, 2026]);
  });
});

describe("fecha de un día no laborable", () => {
  it("acepta solo fechas reales entre 2000 y 2100", () => {
    expect(isRealIsoDate("2027-02-28")).toBe(true);
    expect(isRealIsoDate("2028-02-29")).toBe(true);
    expect(isRealIsoDate("2027-02-29")).toBe(false);
    expect(isRealIsoDate("2027-13-01")).toBe(false);
    expect(isRealIsoDate("27-01-01")).toBe(false);
    expect(isRealIsoDate("1999-12-31")).toBe(false);
    expect(isRealIsoDate("2101-01-01")).toBe(false);
    expect(isRealIsoDate("")).toBe(false);
  });

  it("valida la fecha y el nombre", () => {
    expect(parseHolidayInput(" 2026-12-31 ", "  Cierre   decretado ")).toEqual({ date: "2026-12-31", name: "Cierre decretado" });
    expect(parseHolidayInput("", "Cierre")).toHaveProperty("error");
    expect(parseHolidayInput("2026-02-31", "Cierre")).toHaveProperty("error");
    expect(parseHolidayInput("2026-12-31", " ")).toHaveProperty("error");
    expect(parseHolidayInput("2026-12-31", "x".repeat(121))).toHaveProperty("error");
    expect(parseHolidayInput(null, null)).toHaveProperty("error");
  });
});
