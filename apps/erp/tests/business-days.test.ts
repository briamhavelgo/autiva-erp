import { describe, expect, it } from "vitest";
import { addBusinessDays, businessDaysUntil, isBusinessDay, nthBusinessDayOfMonth } from "@/lib/business-days";

// 2026-12-16 es miércoles.
describe("días hábiles", () => {
  it("de lunes a viernes son hábiles y el fin de semana no", () => {
    expect(isBusinessDay("2026-12-14")).toBe(true); // lunes
    expect(isBusinessDay("2026-12-18")).toBe(true); // viernes
    expect(isBusinessDay("2026-12-19")).toBe(false); // sábado
    expect(isBusinessDay("2026-12-20")).toBe(false); // domingo
  });

  it("un feriado indicado no cuenta como hábil", () => {
    expect(isBusinessDay("2026-12-25", new Set(["2026-12-25"]))).toBe(false);
    expect(addBusinessDays("2026-12-24", 1, new Set(["2026-12-25"]))).toBe("2026-12-28");
  });

  it("suma días hábiles saltando los fines de semana", () => {
    expect(addBusinessDays("2026-12-10", 5)).toBe("2026-12-17"); // jueves -> jueves siguiente
    expect(addBusinessDays("2026-12-11", 5)).toBe("2026-12-18"); // viernes -> viernes siguiente
    expect(addBusinessDays("2026-12-04", 5)).toBe("2026-12-11");
  });

  it("una operación en fin de semana cuenta desde el lunes", () => {
    expect(addBusinessDays("2026-12-12", 5)).toBe("2026-12-18"); // sábado
    expect(addBusinessDays("2026-12-13", 5)).toBe("2026-12-18"); // domingo
  });

  it("sumar cero días deja la misma fecha", () => {
    expect(addBusinessDays("2026-12-16", 0)).toBe("2026-12-16");
  });

  it("cuenta los días hábiles que faltan sin contar hoy", () => {
    expect(businessDaysUntil("2026-12-16", "2026-12-16")).toBe(0);
    expect(businessDaysUntil("2026-12-16", "2026-12-17")).toBe(1);
    expect(businessDaysUntil("2026-12-16", "2026-12-21")).toBe(3); // jueves, viernes y lunes
  });

  it("un plazo pasado da los días hábiles de atraso en negativo", () => {
    expect(businessDaysUntil("2026-12-16", "2026-12-15")).toBe(-1);
    expect(businessDaysUntil("2026-12-16", "2026-12-11")).toBe(-3);
    expect(businessDaysUntil("2026-12-21", "2026-12-18")).toBe(-1); // el fin de semana no suma atraso
  });

  it("encuentra el n-ésimo día hábil de un mes", () => {
    expect(nthBusinessDayOfMonth(2026, 12, 1)).toBe("2026-12-01");
    expect(nthBusinessDayOfMonth(2026, 12, 15)).toBe("2026-12-21");
    expect(nthBusinessDayOfMonth(2027, 1, 15)).toBe("2027-01-21"); // el 1 de enero de 2027 es viernes
  });
});
