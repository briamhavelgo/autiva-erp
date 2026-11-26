import { describe, expect, it } from "vitest";
import {
  AGREEMENT_TIME_REQUIRED_TYPES,
  agreementEditChanges,
  agreementFormSchema,
  agreementsByOrder,
  agreementUpdateSchema,
  cancelSchema,
  canCancelAgreement,
  canManageAgreement,
  canReopenAgreement,
  findSimilarAgreement,
  fulfilSchema,
  isAgreementOverdue,
  isAgreementTimeRequired,
  isPastCommittedDateChange,
  isValidCalendarDate,
  normalizeAgreementText,
  normalizeCommittedTime,
  normalizeNewlines,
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

describe("hora comprometida (respuesta 9: fecha obligatoria, hora opcional)", () => {
  it("sin hora el acuerdo es válido y queda en null", () => {
    expect(agreementFormSchema.parse(valid).committed_time).toBeNull();
    expect(agreementFormSchema.parse({ ...valid, committed_time: "  " }).committed_time).toBeNull();
    const { idempotency_key: _key, ...edit } = valid;
    expect(agreementUpdateSchema.parse(edit).committed_time).toBeNull();
  });

  it("acepta HH:MM y HH:MM:SS y la normaliza a HH:MM", () => {
    expect(agreementFormSchema.parse({ ...valid, committed_time: "09:30" }).committed_time).toBe("09:30");
    expect(agreementFormSchema.parse({ ...valid, committed_time: "23:59:30" }).committed_time).toBe("23:59");
    expect(agreementFormSchema.parse({ ...valid, committed_time: " 00:00 " }).committed_time).toBe("00:00");
  });

  it.each(["24:00", "9:30", "12:60", "abc", "10:30pm"])("rechaza la hora %j", (committed_time) => {
    const result = agreementFormSchema.safeParse({ ...valid, committed_time });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain("Hora");
  });

  it("ningún tipo exige hora hasta que el negocio confirme cuáles", () => {
    expect(AGREEMENT_TIME_REQUIRED_TYPES).toEqual([]);
    expect(isAgreementTimeRequired("review")).toBe(false);
  });

  it("normalizeCommittedTime recorta la hora de la base a HH:MM", () => {
    expect(normalizeCommittedTime("10:30:00")).toBe("10:30");
    expect(normalizeCommittedTime("10:30")).toBe("10:30");
    expect(normalizeCommittedTime(null)).toBeNull();
    expect(normalizeCommittedTime("")).toBeNull();
    expect(normalizeCommittedTime(undefined)).toBeNull();
  });

  it("el historial de ediciones reconoce el cambio de hora", () => {
    const changes = agreementEditChanges({
      changed_fields: ["committed_time"],
      changes: { committed_time: { from: "10:30:00", to: null } }
    });
    expect(changes).toEqual([{ field: "committed_time", from: "10:30:00", to: null }]);
  });
});

describe("isValidCalendarDate", () => {
  it("valida fechas reales, incluido el 29 de febrero", () => {
    expect(isValidCalendarDate("2028-02-29")).toBe(true);
    expect(isValidCalendarDate("2026-02-29")).toBe(false);
    expect(isValidCalendarDate("2026-13-01")).toBe(false);
  });
});

describe("fecha comprometida", () => {
  it("rechaza fechas pasadas en altas o cambios, pero conserva fechas históricas sin cambio", () => {
    expect(isPastCommittedDateChange("2026-11-10", null, "2026-11-12")).toBe(true);
    expect(isPastCommittedDateChange("2026-11-10", "2026-11-09", "2026-11-12")).toBe(true);
    expect(isPastCommittedDateChange("2026-11-10", "2026-11-10", "2026-11-12")).toBe(false);
    expect(isPastCommittedDateChange("2026-11-12", null, "2026-11-12")).toBe(false);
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

describe("datos del beneficio o regalo (respuesta A2)", () => {
  const benefit = { ...valid, agreement_type: "benefit", description: "24 lavados gratis" };

  it("los datos son opcionales y vacíos se guardan como nulos", () => {
    const parsed = agreementFormSchema.parse(benefit);
    expect(parsed).toMatchObject({ benefit_amount: null, benefit_quantity: null, benefit_km_limit: null, valid_until: null });
  });

  it("acepta monto, cantidad, kilometraje límite y vigencia", () => {
    const parsed = agreementFormSchema.parse({
      ...benefit, benefit_amount: "1200,50", benefit_quantity: "24", benefit_km_limit: "5000", valid_until: "2027-12-01"
    });
    expect(parsed).toMatchObject({ benefit_amount: 1200.5, benefit_quantity: 24, benefit_km_limit: 5000, valid_until: "2027-12-01" });
  });

  it.each([
    ["1200,50", 1200.5],
    ["1,200.50", 1200.5],
    ["1200", 1200]
  ])("interpreta el monto %s correctamente", (benefit_amount, expected) => {
    expect(agreementFormSchema.parse({ ...benefit, benefit_amount }).benefit_amount).toBe(expected);
  });

  it.each([
    [{ benefit_amount: "-1" }, "monto"],
    [{ benefit_amount: "abc" }, "monto"],
    [{ benefit_quantity: "0" }, "cantidad"],
    [{ benefit_quantity: "1.5" }, "cantidad"],
    [{ benefit_km_limit: "0" }, "kilometraje"],
    [{ valid_until: "2027-02-30" }, "Vigencia"],
    [{ valid_until: "2026-11-30" }, "anterior"]
  ])("rechaza %j", (override, fragment) => {
    const result = agreementFormSchema.safeParse({ ...benefit, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain(fragment);
  });

  it("una revisión u otro compromiso no lleva datos de beneficio", () => {
    for (const type of ["review", "other"]) {
      const result = agreementFormSchema.safeParse({ ...benefit, agreement_type: type, benefit_quantity: "3" });
      expect(result.success).toBe(false);
    }
    expect(agreementFormSchema.safeParse({ ...benefit, agreement_type: "review" }).success).toBe(true);
  });

  it("la edición aplica las mismas reglas", () => {
    const { idempotency_key: _key, ...edit } = benefit;
    expect(agreementUpdateSchema.safeParse({ ...edit, benefit_quantity: "12" }).success).toBe(true);
    expect(agreementUpdateSchema.safeParse({ ...edit, agreement_type: "review", benefit_quantity: "12" }).success).toBe(false);
  });
});

describe("saltos de línea", () => {
  it("se guardan como LF aunque el navegador envíe CRLF", () => {
    const parsed = agreementFormSchema.parse({ ...valid, description: "Línea 1\r\nLínea 2\rLínea 3", conditions: "A\r\nB" });
    expect(parsed.description).toBe("Línea 1\nLínea 2\nLínea 3");
    expect(parsed.conditions).toBe("A\nB");
  });

  it("normaliza motivos de estado, reprogramación y descripción de evidencia", () => {
    const { idempotency_key: _key, ...edit } = valid;
    expect(agreementUpdateSchema.parse({ ...edit, reschedule_reason: "A\r\nB" }).reschedule_reason).toBe("A\nB");
    expect(cancelSchema.parse({ reason: "A\r\nB" }).reason).toBe("A\nB");
    expect(normalizeNewlines("A\r\nB")).toBe("A\nB");
  });
});

describe("aviso de acuerdo repetido (respuesta A9)", () => {
  const existing = [
    { agreement_type: "benefit", description: "24 lavados gratis durante un año", status: "pending" },
    { agreement_type: "review", description: "Revisión a los 30 días", status: "fulfilled" },
    { agreement_type: "gift", description: "Kit de emergencia", status: "cancelled" }
  ];

  it("ignora mayúsculas, tildes y espacios", () => {
    expect(normalizeAgreementText("  REVISIÓN   a los 30 Días ")).toBe("revision a los 30 dias");
    expect(findSimilarAgreement({ agreement_type: "review", description: "revision a los 30  dias" }, existing)).toBe(existing[1]);
  });

  it("detecta una descripción contenida en otra del mismo tipo", () => {
    expect(findSimilarAgreement({ agreement_type: "benefit", description: "24 lavados gratis" }, existing)).toBe(existing[0]);
    // Un texto demasiado corto no se considera parecido solo por estar contenido en otro.
    expect(findSimilarAgreement({ agreement_type: "benefit", description: "24 lavados" }, existing)).toBeUndefined();
    expect(findSimilarAgreement({ agreement_type: "benefit", description: "24 lavados gratis durante un año con cera" }, existing)).toBe(existing[0]);
  });

  it("no avisa con otro tipo ni con un acuerdo cancelado", () => {
    expect(findSimilarAgreement({ agreement_type: "gift", description: "Revisión a los 30 días" }, existing)).toBeUndefined();
    expect(findSimilarAgreement({ agreement_type: "gift", description: "Kit de emergencia" }, existing)).toBeUndefined();
  });

  it("no avisa con una descripción vacía", () => {
    expect(findSimilarAgreement({ agreement_type: "benefit", description: "   " }, existing)).toBeUndefined();
  });
});

describe("quién gestiona un acuerdo (respuestas A5 y B4)", () => {
  const agreement = { assigned_to: "resp", created_by: "creador" };

  it("gestionan el responsable, quien lo registró y la gerencia", () => {
    expect(canManageAgreement("sales", "resp", agreement)).toBe(true);
    expect(canManageAgreement("sales", "creador", agreement)).toBe(true);
    expect(canManageAgreement("manager", "otro", agreement)).toBe(true);
    expect(canManageAgreement("admin", "otro", agreement)).toBe(true);
    expect(canManageAgreement("owner", "otro", agreement)).toBe(true);
  });

  it("otro vendedor no gestiona un acuerdo ajeno", () => {
    expect(canManageAgreement("sales", "otro", agreement)).toBe(false);
    expect(canManageAgreement("sales", null, agreement)).toBe(false);
    expect(canManageAgreement("sales", "otro", { assigned_to: null, created_by: null })).toBe(false);
  });

  it("solo la gerencia cancela", () => {
    expect(canCancelAgreement("manager")).toBe(true);
    expect(canCancelAgreement("admin")).toBe(true);
    expect(canCancelAgreement("sales")).toBe(false);
  });
});

describe("números con separador de miles o decimal (es-DO)", () => {
  const benefit = { ...valid, agreement_type: "benefit" };

  it.each([
    ["1,200", 1200],
    ["12,000", 12000],
    ["1,234,567", 1234567],
    ["1200,50", 1200.5],
    ["1200,5", 1200.5],
    ["1,200.50", 1200.5],
    ["1.200,50", 1200.5],
    ["1200.50", 1200.5],
    ["1200", 1200]
  ])("el monto %s se guarda como %s", (benefit_amount, expected) => {
    expect(agreementFormSchema.parse({ ...benefit, benefit_amount }).benefit_amount).toBe(expected);
  });

  it.each([
    ["5,000", 5000],
    ["10,000", 10000],
    ["5000", 5000]
  ])("el kilometraje %s se guarda como %s", (benefit_km_limit, expected) => {
    expect(agreementFormSchema.parse({ ...benefit, benefit_km_limit }).benefit_km_limit).toBe(expected);
  });

  it.each(["12,34,56", "1,2,3", "1..2", "abc", "1,", ",5"])("rechaza el valor ambiguo o inválido %s", (benefit_amount) => {
    expect(agreementFormSchema.safeParse({ ...benefit, benefit_amount }).success).toBe(false);
  });
});
