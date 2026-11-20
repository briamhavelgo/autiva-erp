import { describe, expect, it } from "vitest";
import { agreementRescheduleChange, formatCalendarDate } from "../src/lib/sale-agreements";

describe("agreementRescheduleChange", () => {
  it("devuelve la fecha anterior y la nueva guardadas en el historial", () => {
    expect(agreementRescheduleChange({ from: "2026-12-05", to: "2026-12-12" })).toEqual({ from: "2026-12-05", to: "2026-12-12" });
  });

  it("ignora un meta vacío, ajeno o con fechas inválidas", () => {
    expect(agreementRescheduleChange(null)).toBeNull();
    expect(agreementRescheduleChange({})).toBeNull();
    expect(agreementRescheduleChange("2026-12-05")).toBeNull();
    expect(agreementRescheduleChange({ from: "2026-12-05" })).toBeNull();
    expect(agreementRescheduleChange({ from: "2026-02-30", to: "2026-12-12" })).toBeNull();
    expect(agreementRescheduleChange({ from: 20261205, to: 20261212 })).toBeNull();
  });
});

describe("formatCalendarDate", () => {
  it("formatea una fecha de calendario sin desfase de día", () => {
    expect(formatCalendarDate("2026-12-05")).toBe("5 dic 2026");
    expect(formatCalendarDate("2026-01-01")).toBe("1 ene 2026");
  });

  it("deja intacto un valor que no es una fecha válida", () => {
    expect(formatCalendarDate("2026-02-30")).toBe("2026-02-30");
    expect(formatCalendarDate("")).toBe("");
  });
});
