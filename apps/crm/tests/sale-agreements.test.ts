import { describe, expect, it } from "vitest";
import {
  agreementFormSchema,
  agreementsByOrder,
  agreementUpdateSchema,
  cancelSchema,
  canReopenAgreement,
  fulfilSchema,
  isAgreementOverdue,
  isValidCalendarDate,
  reopenSchema,
  stepProgress,
  stepTitleSchema
} from "../src/lib/sale-agreements";

const valid = {
  agreement_type: "gift",
  description: "Kit de emergencia",
  conditions: "",
  assigned_to: "11111111-1111-4111-8111-111111111111",
  committed_date: "2026-12-01",
  idempotency_key: "22222222-2222-4222-8222-222222222222"
};

describe("agreementFormSchema", () => {
  it("acepta un acuerdo completo y recorta espacios", () => {
    const parsed = agreementFormSchema.parse({ ...valid, description: "  Kit de emergencia  ", conditions: "  Con la entrega " });
    expect(parsed.description).toBe("Kit de emergencia");
    expect(parsed.conditions).toBe("Con la entrega");
  });

  it.each([
    [{ agreement_type: "descuento" }, "Tipo"],
    [{ description: "   " }, "Describe"],
    [{ description: "x".repeat(2001) }, "2,000"],
    [{ conditions: "x".repeat(2001) }, "2,000"],
    [{ assigned_to: "" }, "responsable"],
    [{ committed_date: "2026-02-30" }, "Fecha"],
    [{ committed_date: "01/12/2026" }, "Fecha"],
    [{ idempotency_key: "abc" }, "Formulario"]
  ])("rechaza %j", (override, fragment) => {
    const result = agreementFormSchema.safeParse({ ...valid, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain(fragment);
  });

  it("la edición no exige la llave de idempotencia", () => {
    const { idempotency_key: _key, ...edit } = valid;
    expect(agreementUpdateSchema.safeParse(edit).success).toBe(true);
  });
});

describe("isValidCalendarDate", () => {
  it("valida fechas reales, incluido el 29 de febrero", () => {
    expect(isValidCalendarDate("2028-02-29")).toBe(true);
    expect(isValidCalendarDate("2026-02-29")).toBe(false);
    expect(isValidCalendarDate("2026-13-01")).toBe(false);
  });
});

describe("isAgreementOverdue", () => {
  it("solo vence un acuerdo pendiente con fecha pasada", () => {
    expect(isAgreementOverdue("pending", "2026-11-10", "2026-11-12")).toBe(true);
    expect(isAgreementOverdue("pending", "2026-11-12", "2026-11-12")).toBe(false);
    expect(isAgreementOverdue("fulfilled", "2026-11-10", "2026-11-12")).toBe(false);
    expect(isAgreementOverdue("cancelled", "2026-11-10", "2026-11-12")).toBe(false);
  });
});

describe("seguimiento del acuerdo", () => {
  it("solo gerencia puede reabrir", () => {
    expect(canReopenAgreement("owner")).toBe(true);
    expect(canReopenAgreement("admin")).toBe(true);
    expect(canReopenAgreement("manager")).toBe(true);
    expect(canReopenAgreement("sales")).toBe(false);
    expect(canReopenAgreement(null)).toBe(false);
  });

  it("cuenta los pasos hechos y los pendientes", () => {
    expect(stepProgress([])).toEqual({ done: 0, total: 0, pending: 0 });
    expect(stepProgress([{ status: "done" }, { status: "pending" }, { status: "done" }])).toEqual({ done: 2, total: 3, pending: 1 });
  });

  it("el paso necesita texto y un máximo", () => {
    expect(stepTitleSchema.safeParse("  ").success).toBe(false);
    expect(stepTitleSchema.safeParse("x".repeat(301)).success).toBe(false);
    expect(stepTitleSchema.parse("  Agendar taller ")).toBe("Agendar taller");
  });

  it("cumplir exige fecha real válida y permite un motivo vacío", () => {
    expect(fulfilSchema.safeParse({ fulfilled_on: "2026-11-12", reason: "" }).success).toBe(true);
    expect(fulfilSchema.safeParse({ fulfilled_on: "2026-02-30", reason: "" }).success).toBe(false);
    expect(fulfilSchema.safeParse({ fulfilled_on: "", reason: "x" }).success).toBe(false);
  });

  it("cancelar y reabrir exigen motivo", () => {
    expect(cancelSchema.safeParse({ reason: "   " }).success).toBe(false);
    expect(cancelSchema.safeParse({ reason: "El cliente renunció" }).success).toBe(true);
    expect(reopenSchema.safeParse({ reason: "" }).success).toBe(false);
    expect(reopenSchema.safeParse({ reason: "x".repeat(1001) }).success).toBe(false);
  });
});

describe("agreementsByOrder", () => {
  it("agrupa por venta conservando el orden", () => {
    const grouped = agreementsByOrder([
      { id: "a", sale_order_id: "o1" },
      { id: "b", sale_order_id: "o2" },
      { id: "c", sale_order_id: "o1" }
    ]);
    expect(grouped.get("o1")?.map((r) => r.id)).toEqual(["a", "c"]);
    expect(grouped.get("o2")?.map((r) => r.id)).toEqual(["b"]);
  });
});
