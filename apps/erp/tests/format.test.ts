import { describe, expect, it } from "vitest";
import { fmtDate, fmtMoney, fmtMoneyDecimal } from "@/lib/format";

describe("fmtDate", () => {
  it("keeps the calendar day of date-only values regardless of the timezone", () => {
    expect(fmtDate("2026-10-05")).toContain("5");
    expect(fmtDate("2026-10-05")).not.toContain("4");
  });

  it("formats timestamps and empty values", () => {
    expect(fmtDate("2026-10-14T17:54:59.454673+00:00")).toContain("2026");
    expect(fmtDate(null)).toBe("-");
  });
});

describe("fmtMoney", () => {
  // El formateador ya incluye el símbolo de la moneda: anteponer "RD$ " en la pantalla produce "RD$ RD$...".
  it("includes the currency symbol itself, so callers must not prefix it", () => {
    expect(fmtMoney(1234567, "DOP")).toMatch(/^RD\$\s?1[.,]234[.,]567$/);
    expect(fmtMoney(1234567, "DOP")).not.toMatch(/RD\$.*RD\$/);
    expect(fmtMoney(1234567, "USD")).toMatch(/^US\$\s?1[.,]234[.,]567$/);
    expect(fmtMoneyDecimal(1234.5, "DOP")).toMatch(/^RD\$/);
  });

  it("returns a dash for empty amounts", () => {
    expect(fmtMoney(null)).toBe("-");
    expect(fmtMoneyDecimal(undefined)).toBe("-");
  });
});
