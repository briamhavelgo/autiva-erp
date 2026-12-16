import { describe, expect, it } from "vitest";
import type { CashPayment } from "@/lib/compliance-alerts";
import { panelCounters } from "@/lib/compliance-panel";
import {
  buildEnhancedCashCases,
  buildEnhancedDiligenceAlerts,
  diligenceWithCash,
  dailyCashByAct,
  enhancedDiligenceGaps,
  ENHANCED_DILIGENCE_CASH_USD,
  residencyOf,
  type DiligenceProfile
} from "@/lib/enhanced-diligence";

function payment(overrides: Partial<CashPayment> = {}): CashPayment {
  return {
    actKey: "orden-1",
    orderNo: "OV-0001",
    customerId: "cliente-1",
    customerName: "John Smith",
    date: "2026-12-10",
    currency: "USD",
    amount: 16000,
    exchangeRate: null,
    ...overrides
  };
}

const COMPLETE: DiligenceProfile = { residenceCountry: "US", bankReference: "Banco X, cuenta ****1234", commercialReferences: "Dos referencias", verificationNotes: "Pasaporte verificado" };
const EMPTY: DiligenceProfile = { residenceCountry: "US", bankReference: null, commercialReferences: "  ", verificationNotes: null };

describe("efectivo diario por operación", () => {
  it("suma en un mismo día los cobros de la misma operación", () => {
    const days = dailyCashByAct([payment({ amount: 9000 }), payment({ amount: 7000 })], null);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ actKey: "orden-1", date: "2026-12-10", usd: 16000 });
  });

  it("no mezcla días distintos ni operaciones distintas", () => {
    const days = dailyCashByAct([payment({ amount: 9000 }), payment({ amount: 9000, date: "2026-12-11" }), payment({ actKey: "orden-2", orderNo: "OV-2", amount: 9000 })], null);
    expect(days).toHaveLength(3);
    expect(days.every((day) => day.usd === 9000)).toBe(true);
  });

  it("convierte los pesos con el tipo de cambio de la operación o el de referencia", () => {
    const days = dailyCashByAct([payment({ currency: "DOP", amount: 600000, exchangeRate: 60 }), payment({ actKey: "orden-2", currency: "DOP", amount: 300000 })], 50);
    expect(days.find((day) => day.actKey === "orden-1")?.usd).toBe(10000);
    expect(days.find((day) => day.actKey === "orden-2")?.usd).toBe(6000);
  });

  it("cuenta los cobros en pesos sin tipo de cambio aparte, sin adivinar", () => {
    const [day] = dailyCashByAct([payment({ currency: "DOP", amount: 900000, exchangeRate: null })], null);
    expect(day).toMatchObject({ usd: 0, unconverted: 1 });
  });
});

describe("residencia", () => {
  it("DO es residente, otro país no residente y sin país no se sabe", () => {
    expect(residencyOf("DO")).toBe("resident");
    expect(residencyOf("do")).toBe("resident");
    expect(residencyOf("US")).toBe("non_resident");
    expect(residencyOf(null)).toBe("unknown");
    expect(residencyOf("  ")).toBe("unknown");
  });
});

describe("debida diligencia ampliada: lo que falta en la ficha (art. 26, párrafo II)", () => {
  it("sin ficha falta todo", () => {
    expect(enhancedDiligenceGaps(null).map((gap) => gap.key)).toEqual(["bank_reference", "verification", "commercial_references"]);
  });

  it("ignora los campos en blanco", () => {
    expect(enhancedDiligenceGaps(EMPTY).map((gap) => gap.key)).toEqual(["bank_reference", "verification", "commercial_references"]);
  });

  it("no falta nada si los tres datos están", () => {
    expect(enhancedDiligenceGaps(COMPLETE)).toEqual([]);
  });

  it("señala solo lo que falta", () => {
    expect(enhancedDiligenceGaps({ ...COMPLETE, bankReference: null }).map((gap) => gap.key)).toEqual(["bank_reference"]);
  });
});

describe("casos del art. 26 e", () => {
  const profiles = new Map<string, DiligenceProfile>([["cliente-1", EMPTY]]);

  it("usa la cifra de la norma", () => {
    expect(ENHANCED_DILIGENCE_CASH_USD).toBe(15000);
  });

  it("marca como pendiente al no residente con efectivo diario mayor a US$15,000", () => {
    const cases = buildEnhancedCashCases([payment()], null, profiles);
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ residency: "non_resident", hasKyc: true, pending: true });
    expect(cases[0]!.gaps).toHaveLength(3);
  });

  it("exige que sea mayor a US$15,000: exactamente 15,000 no aplica", () => {
    expect(buildEnhancedCashCases([payment({ amount: 15000 })], null, profiles)).toEqual([]);
    expect(buildEnhancedCashCases([payment({ amount: 15000.01 })], null, profiles)).toHaveLength(1);
  });

  it("suma varios cobros del mismo acto en el mismo día", () => {
    expect(buildEnhancedCashCases([payment({ amount: 8000 }), payment({ amount: 7500 })], null, profiles)).toHaveLength(1);
  });

  it("no suma cobros de días distintos: es un umbral diario", () => {
    expect(buildEnhancedCashCases([payment({ amount: 8000 }), payment({ amount: 8000, date: "2026-12-11" })], null, profiles)).toEqual([]);
  });

  it("no incluye a los residentes", () => {
    const resident = new Map([["cliente-1", { ...COMPLETE, residenceCountry: "DO" }]]);
    expect(buildEnhancedCashCases([payment()], null, resident)).toEqual([]);
  });

  it("un no residente con la ficha completa aparece pero ya no está pendiente", () => {
    const [item] = buildEnhancedCashCases([payment()], null, new Map([["cliente-1", COMPLETE]]));
    expect(item).toMatchObject({ residency: "non_resident", pending: false, gaps: [] });
  });

  it("si no se sabe la residencia (sin ficha o sin país) queda pendiente", () => {
    const noProfile = buildEnhancedCashCases([payment()], null, new Map());
    expect(noProfile[0]).toMatchObject({ residency: "unknown", hasKyc: false, pending: true });
    const noCountry = buildEnhancedCashCases([payment()], null, new Map([["cliente-1", { ...COMPLETE, residenceCountry: null }]]));
    expect(noCountry[0]).toMatchObject({ residency: "unknown", hasKyc: true, pending: true });
  });

  it("una operación sin cliente no se descarta", () => {
    const [item] = buildEnhancedCashCases([payment({ customerId: null })], null, profiles);
    expect(item).toMatchObject({ residency: "unknown", hasKyc: false });
  });

  it("ordena primero los pendientes y después lo más reciente", () => {
    const mixed = new Map<string, DiligenceProfile>([["cliente-1", COMPLETE], ["cliente-2", EMPTY]]);
    const cases = buildEnhancedCashCases(
      [
        payment({ actKey: "a", orderNo: "OV-A", date: "2026-12-14" }),
        payment({ actKey: "b", orderNo: "OV-B", date: "2026-12-10", customerId: "cliente-2" }),
        payment({ actKey: "c", orderNo: "OV-C", date: "2026-12-12", customerId: "cliente-2" })
      ],
      null,
      mixed
    );
    expect(cases.map((item) => item.act.orderNo)).toEqual(["OV-C", "OV-B", "OV-A"]);
  });
});

describe("alertas del art. 26 e", () => {
  const profiles = new Map<string, DiligenceProfile>([["cliente-1", { ...EMPTY, bankReference: "Banco X" }]]);

  it("avisa del no residente y dice qué falta", () => {
    const alerts = buildEnhancedDiligenceAlerts(buildEnhancedCashCases([payment()], null, profiles));
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: "dda_cash_nonresident", link: "/customers/cliente-1/kyc", dedupe_key: "dda-cash-nonresident:orden-1:2026-12-10" });
    expect(alerts[0]!.body).toContain("evidencia de verificación de los datos");
    expect(alerts[0]!.body).toContain("referencias comerciales");
    expect(alerts[0]!.body).not.toContain("información bancaria");
    expect(alerts[0]!.body).toContain("art. 26 e");
  });

  it("no avisa si la ficha ya tiene todo", () => {
    expect(buildEnhancedDiligenceAlerts(buildEnhancedCashCases([payment()], null, new Map([["cliente-1", COMPLETE]])))).toEqual([]);
  });

  it("pide registrar la residencia cuando no se sabe", () => {
    const [alert] = buildEnhancedDiligenceAlerts(buildEnhancedCashCases([payment()], null, new Map()));
    expect(alert).toMatchObject({ type: "dda_cash_residency_unknown", dedupe_key: "dda-cash-unknown:orden-1:2026-12-10" });
    expect(alert!.body).toContain("país de residencia");
  });

  it("una operación sin cliente envía a la orden y no a una ficha", () => {
    const [alert] = buildEnhancedDiligenceAlerts(buildEnhancedCashCases([payment({ customerId: null })], null, new Map()));
    expect(alert!.link).toBe("/sales/orden-1");
  });

  it("un aviso por día de la misma operación", () => {
    const alerts = buildEnhancedDiligenceAlerts(buildEnhancedCashCases([payment(), payment({ date: "2026-12-11" })], null, profiles));
    expect(alerts.map((alert) => alert.dedupe_key)).toEqual(["dda-cash-nonresident:orden-1:2026-12-11", "dda-cash-nonresident:orden-1:2026-12-10"]);
  });
});

describe("contador del panel", () => {
  it("cuenta solo los casos pendientes", () => {
    const cases = buildEnhancedCashCases(
      [payment(), payment({ actKey: "b", orderNo: "OV-B", customerId: "cliente-2" })],
      null,
      new Map([["cliente-1", EMPTY], ["cliente-2", COMPLETE]])
    );
    expect(cases).toHaveLength(2);
    expect(panelCounters({ rows: [], withoutRate: [] }, [], cases).enhancedPending).toBe(1);
  });

  it("sin casos el contador es cero", () => {
    expect(panelCounters({ rows: [], withoutRate: [] }, []).enhancedPending).toBe(0);
  });
});

describe("tipo de debida diligencia de la ficha", () => {
  it("un no residente con efectivo diario alto pasa a ampliada aunque su riesgo sea bajo", () => {
    expect(diligenceWithCash("low", [{ residency: "non_resident" }])).toBe("enhanced");
  });

  it("sin casos, o si solo falta saber la residencia, queda la del riesgo", () => {
    expect(diligenceWithCash("low", [])).toBe("simplified");
    expect(diligenceWithCash("medium", [{ residency: "unknown" }])).toBe("normal");
    expect(diligenceWithCash("high", [])).toBe("enhanced");
  });
});
