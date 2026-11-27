import { describe, expect, it } from "vitest";
import { addMonthsKeepingDay, attachClosingCharges, buildFinancingLegs, buildLegReceivablePayload, parseExtraFinancingLegs } from "../src/lib/financing-legs";

const BANK = "11111111-1111-4111-8111-111111111111";
const ALFA = "22222222-2222-4222-8222-222222222222";

const base = {
  externalAmount: 80_000,
  primaryEntityId: BANK,
  primaryRate: 12,
  primaryTerm: 36,
  extras: [],
  dealerAmount: 0,
  dealerRate: 0,
  dealerTerm: 0
};

describe("tramos de financiamiento", () => {
  it("una sola financiera externa recibe todo el monto externo", () => {
    const { legs, error } = buildFinancingLegs(base);
    expect(error).toBeUndefined();
    expect(legs).toEqual([{ creditor_kind: "external", financial_entity_id: BANK, principal: 80_000, annual_rate: 12, term_months: 36 }]);
  });

  it("banco + Alfa Global: la principal recibe el remanente de la adicional", () => {
    const { legs } = buildFinancingLegs({ ...base, extras: [{ financial_entity_id: ALFA, principal: 30_000, annual_rate: 0, term_months: 6 }] });
    expect(legs.map((leg) => [leg.financial_entity_id, leg.principal])).toEqual([[BANK, 50_000], [ALFA, 30_000]]);
    expect(legs.every((leg) => leg.creditor_kind === "external")).toBe(true);
    expect(legs.reduce((sum, leg) => sum + leg.principal, 0)).toBe(80_000);
  });

  it("si las adicionales cubren todo, la principal desaparece", () => {
    const { legs } = buildFinancingLegs({ ...base, extras: [{ financial_entity_id: ALFA, principal: 80_000, annual_rate: 0, term_months: 12 }] });
    expect(legs).toHaveLength(1);
    expect(legs[0]?.financial_entity_id).toBe(ALFA);
  });

  it("las adicionales no pueden sumar más que el monto externo", () => {
    expect(buildFinancingLegs({ ...base, extras: [{ financial_entity_id: ALFA, principal: 90_000, annual_rate: 0, term_months: 6 }] }).error).toMatch(/suman más/);
  });

  it("el tramo del dealer es un acreedor aparte", () => {
    const { legs } = buildFinancingLegs({ ...base, externalAmount: 50_000, dealerAmount: 30_000, dealerTerm: 6 });
    expect(legs.map((leg) => leg.creditor_kind)).toEqual(["external", "dealer"]);
    expect(legs[1]).toMatchObject({ financial_entity_id: null, principal: 30_000, term_months: 6 });
  });

  it("solo dealer: un único tramo del dealer", () => {
    const { legs } = buildFinancingLegs({ ...base, externalAmount: 0, primaryEntityId: null, dealerAmount: 80_000, dealerTerm: 12 });
    expect(legs).toHaveLength(1);
    expect(legs[0]?.creditor_kind).toBe("dealer");
  });

  it("entidad escrita a mano sin adicionales usa el flujo anterior (sin tramos)", () => {
    expect(buildFinancingLegs({ ...base, primaryEntityId: null })).toEqual({ legs: [] });
  });

  it("entidad a mano con adicionales pide elegir la principal del catálogo", () => {
    expect(buildFinancingLegs({ ...base, primaryEntityId: null, extras: [{ financial_entity_id: ALFA, principal: 10_000, annual_rate: 0, term_months: 6 }] }).error).toMatch(/principal/);
  });

  it("no repite una financiera", () => {
    expect(buildFinancingLegs({ ...base, extras: [{ financial_entity_id: BANK, principal: 10_000, annual_rate: 0, term_months: 6 }] }).error).toMatch(/una sola vez/);
  });

  it("exige plazo en la principal y en el tramo del dealer", () => {
    expect(buildFinancingLegs({ ...base, primaryTerm: 0 }).error).toMatch(/plazo/);
    expect(buildFinancingLegs({ ...base, dealerAmount: 5_000, dealerTerm: 0 }).error).toMatch(/plazo/);
  });
});

describe("financieras adicionales (entrada del formulario)", () => {
  it("vacío no es error", () => {
    expect(parseExtraFinancingLegs("")).toEqual({ legs: [] });
    expect(parseExtraFinancingLegs(undefined)).toEqual({ legs: [] });
    expect(parseExtraFinancingLegs("[]")).toEqual({ legs: [] });
  });

  it("acepta un tramo válido", () => {
    const { legs, error } = parseExtraFinancingLegs(JSON.stringify([{ financial_entity_id: ALFA, principal: "30000.456", annual_rate: "0", term_months: 6 }]));
    expect(error).toBeUndefined();
    expect(legs).toEqual([{ financial_entity_id: ALFA, principal: 30_000.46, annual_rate: 0, term_months: 6 }]);
  });

  it("rechaza JSON inválido, montos y plazos faltantes y más de 4 tramos", () => {
    expect(parseExtraFinancingLegs("{no").error).toBeTruthy();
    expect(parseExtraFinancingLegs(JSON.stringify([{ financial_entity_id: "", principal: 1, term_months: 6 }])).error).toMatch(/Selecciona/);
    expect(parseExtraFinancingLegs(JSON.stringify([{ financial_entity_id: ALFA, principal: 0, term_months: 6 }])).error).toMatch(/monto/);
    expect(parseExtraFinancingLegs(JSON.stringify([{ financial_entity_id: ALFA, principal: 10, term_months: 0 }])).error).toMatch(/plazo/);
    const many = Array.from({ length: 5 }, () => ({ financial_entity_id: ALFA, principal: 1, term_months: 6 }));
    expect(parseExtraFinancingLegs(JSON.stringify(many)).error).toMatch(/máximo 4/);
  });
});

describe("addMonthsKeepingDay", () => {
  it("conserva el día del mes", () => {
    expect(addMonthsKeepingDay("2026-04-11", 1)).toBe("2026-05-11");
    expect(addMonthsKeepingDay("2026-04-11", 12)).toBe("2027-04-11");
  });

  it("cruza el fin de año", () => {
    expect(addMonthsKeepingDay("2026-11-17", 1)).toBe("2026-12-17");
    expect(addMonthsKeepingDay("2026-11-17", 2)).toBe("2027-01-17");
    expect(addMonthsKeepingDay("2026-12-31", 14)).toBe("2028-02-29");
  });

  it("usa el último día del mes cuando el día no existe, incluido el año bisiesto", () => {
    expect(addMonthsKeepingDay("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonthsKeepingDay("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonthsKeepingDay("2026-05-31", 1)).toBe("2026-06-30");
    expect(addMonthsKeepingDay("2026-01-30", 1)).toBe("2026-02-28");
  });

  it("siempre cuenta desde la fecha original", () => {
    expect(addMonthsKeepingDay("2026-01-31", 2)).toBe("2026-03-31");
  });
});

describe("calendario de un tramo", () => {
  const now = new Date("2026-11-17T12:00:00.000Z");
  const leg = { id: "leg-1", position: 2, creditor_kind: "external" as const, entity_name: "Alfa Global", principal: "30000", annual_rate: "0", term_months: 6 };

  it("sin interés reparte el principal en cuotas iguales", () => {
    const payload = buildLegReceivablePayload(leg, "OV-1", now);
    expect(payload?.description).toBe("Financiamiento Alfa Global OV-1");
    expect(payload?.principal).toBe(30_000);
    expect(payload?.interest).toBe(0);
    expect(payload?.amortizations).toHaveLength(6);
    expect(payload?.amortizations.reduce((sum, item) => sum + Math.round(item.amount * 100), 0)).toBe(3_000_000);
    expect(payload?.start_date).toBe("2026-11-17");
    expect(payload?.next_due_date).toBe("2026-12-17");
  });

  it("con interés el calendario cuadra con el total", () => {
    const payload = buildLegReceivablePayload({ ...leg, principal: 50_000, annual_rate: 12, term_months: 36 }, "OV-1", now);
    expect(payload?.amortizations).toHaveLength(36);
    expect(payload?.amortizations.reduce((sum, item) => sum + Math.round(item.amount * 100), 0)).toBe(Math.round((payload?.total ?? 0) * 100));
    expect(payload?.interest).toBeGreaterThan(0);
  });

  it("el tramo del dealer se nombra como financiamiento directo", () => {
    expect(buildLegReceivablePayload({ ...leg, creditor_kind: "dealer", entity_name: "Dealer" }, "OV-1", now)?.description).toBe("Financiamiento directo del dealer OV-1");
  });

  it("las cuotas vencen el mismo día de cada mes, no cada 30 días", () => {
    const payload = buildLegReceivablePayload(leg, "OV-1", new Date("2026-03-11T12:00:00.000Z"));
    expect(payload?.amortizations.map((item) => item.due_date)).toEqual(["2026-04-11", "2026-05-11", "2026-06-11", "2026-07-11", "2026-08-11", "2026-09-11"]);
  });

  it("si el mes no tiene ese día, la cuota cae el último día y no se arrastra a los meses siguientes", () => {
    const payload = buildLegReceivablePayload({ ...leg, term_months: 4 }, "OV-1", new Date("2026-01-31T12:00:00.000Z"));
    expect(payload?.next_due_date).toBe("2026-02-28");
    expect(payload?.amortizations.map((item) => item.due_date)).toEqual(["2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
  });

  it("sin plazo no genera calendario", () => {
    expect(buildLegReceivablePayload({ ...leg, term_months: 0 }, "OV-1", now)).toBeNull();
  });
});

describe("gastos de cierre por tramo", () => {
  const ALFA_ID = "22222222-2222-4222-8222-222222222222";
  const BANK_ID = "11111111-1111-4111-8111-111111111111";
  const legs = [
    { creditor_kind: "external" as const, financial_entity_id: BANK_ID, principal: 50_000, annual_rate: 12, term_months: 36 },
    { creditor_kind: "external" as const, financial_entity_id: ALFA_ID, principal: 30_000, annual_rate: 0, term_months: 6 }
  ];
  const charge = (overrides = {}) => ({
    leg_ref: ALFA_ID,
    concept: "Gastos de cierre",
    beneficiary_kind: "financier" as const,
    basis: "fixed" as const,
    value: 3_000,
    mode: "financed" as const,
    interest_on_charge: false,
    tax_treatment: "none" as const,
    tax_rate: 0,
    amount_includes_tax: false,
    ...overrides
  });
  const context = { salePrice: 1_000_000, actorId: "actor-1" };

  it("sin cargos deja los tramos como están", () => {
    expect(attachClosingCharges(legs, [], context).legs).toEqual(legs);
  });

  it("reparte cada cargo en su tramo (por financiera)", () => {
    const { legs: result, error } = attachClosingCharges(legs, [charge(), charge({ leg_ref: BANK_ID, concept: "Comisión", mode: "paid" })], context);
    expect(error).toBeUndefined();
    expect(result[0]?.charges?.map((c) => c.concept)).toEqual(["Comisión"]);
    expect(result[1]?.charges?.map((c) => c.concept)).toEqual(["Gastos de cierre"]);
  });

  it("un cargo con porcentaje usa el monto del tramo", () => {
    const { legs: result } = attachClosingCharges(legs, [charge({ basis: "percent_leg", value: 10 })], context);
    expect(result[1]?.charges?.[0]?.total_amount).toBe(3_000);
  });

  it("la condonación guarda quién la autorizó; los demás modos no", () => {
    const waived = attachClosingCharges(legs, [charge({ mode: "waived", waiver_reason: "Promoción", waiver_cost_borne_by: "dealer" })], context);
    expect(waived.legs[1]?.charges?.[0]?.waiver_authorized_by).toBe("actor-1");
    const paid = attachClosingCharges(legs, [charge({ mode: "paid" })], context);
    expect(paid.legs[1]?.charges?.[0]?.waiver_authorized_by).toBeNull();
  });

  it("rechaza un cargo sin tramo, o cargos sin ninguna financiera del catálogo", () => {
    expect(attachClosingCharges(legs, [charge({ leg_ref: "otra" })], context).error).toMatch(/no está en la venta/);
    expect(attachClosingCharges([], [charge()], context).error).toMatch(/catálogo/);
    expect(attachClosingCharges(legs, [charge({ leg_ref: "dealer" })], context).error).toMatch(/no está en la venta/);
  });

  it("propaga los errores de validación de la línea", () => {
    expect(attachClosingCharges(legs, [charge({ value: 0 })], context).error).toMatch(/mayor que cero/);
    expect(attachClosingCharges([{ ...legs[1]!, term_months: 0 }], [charge()], context).error).toMatch(/plazo/);
  });

  it("el calendario del tramo suma el cargo financiado y cuadra", () => {
    const leg = { id: "leg-2", position: 2, creditor_kind: "external" as const, entity_name: "Alfa Global", principal: "30000", annual_rate: "0", term_months: 6 };
    const payload = buildLegReceivablePayload(leg, "OV-1", new Date("2026-11-17T12:00:00.000Z"), [{ mode: "financed", interest_on_charge: false, total_amount: "3000.01" }, { mode: "paid", interest_on_charge: false, total_amount: 500 }]);
    expect(payload?.principal).toBe(33_000.01);
    expect(payload?.total).toBe(33_000.01);
    expect(payload?.amortizations.reduce((sum, item) => sum + Math.round(item.amount * 100), 0)).toBe(3_300_001);
  });
});
