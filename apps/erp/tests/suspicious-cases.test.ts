import { describe, expect, it } from "vitest";
import {
  deadlineStatus,
  isValidMonth,
  monthlyStats,
  needsProsecutorNotice,
  parseDecisionInput,
  parseProsecutorNotice,
  prosecutorNoticePending,
  parseSuspicionInput,
  previousMonth,
  rosDeadline,
  signalLabel,
  sortOpenCases,
  SUSPICION_SIGNALS,
  type SuspiciousCase
} from "@/lib/suspicious-cases";

const TODAY = "2026-12-16"; // miércoles

function item(overrides: Partial<SuspiciousCase> = {}): SuspiciousCase {
  return {
    id: "caso-1",
    customerId: "cliente-1",
    customerName: "Pedro Jiménez",
    saleOrderId: null,
    orderNo: null,
    branchName: "Santo Domingo",
    signals: [],
    description: "El cliente no explicó el origen del dinero",
    operationOn: "2026-12-10",
    attempted: false,
    amount: 750000,
    currency: "DOP",
    status: "reported",
    analysis: "No guarda relación con su perfil",
    decidedAt: "2026-12-12T15:00:00Z",
    reportedOn: "2026-12-12",
    reference: null,
    prosecutorNotifiedOn: null,
    prosecutorReference: null,
    createdAt: "2026-12-10T15:00:00Z",
    ...overrides
  };
}

describe("señales de alerta", () => {
  it("incluye las nueve señales del art. 38, la lista de la ONU del art. 40 y una abierta", () => {
    expect(SUSPICION_SIGNALS).toHaveLength(11);
    expect(new Set(SUSPICION_SIGNALS.map((signal) => signal.key)).size).toBe(11);
    expect(SUSPICION_SIGNALS.filter((signal) => signal.norm.startsWith("art. 38 ")).map((signal) => signal.norm)).toEqual([
      "art. 38 a", "art. 38 b", "art. 38 c", "art. 38 d", "art. 38 e", "art. 38 f", "art. 38 g", "art. 38 h", "art. 38 i"
    ]);
    expect(SUSPICION_SIGNALS.some((signal) => signal.key === "un_listed" && signal.norm === "art. 40")).toBe(true);
  });

  it("muestra la etiqueta de una señal y, si no la conoce, su clave", () => {
    expect(signalLabel("full_cash_prepayment")).toContain("Pago total anticipado");
    expect(signalLabel("desconocida")).toBe("desconocida");
  });
});

describe("plazo de 5 días hábiles (art. 36)", () => {
  it("corre desde la operación", () => {
    expect(rosDeadline("2026-12-10")).toBe("2026-12-17");
    expect(rosDeadline("2026-12-11")).toBe("2026-12-18");
  });

  it("clasifica un caso según los días hábiles que faltan", () => {
    expect(deadlineStatus("2026-12-14", TODAY)).toMatchObject({ deadline: "2026-12-21", daysLeft: 3, state: "ok" });
    expect(deadlineStatus("2026-12-11", TODAY)).toMatchObject({ daysLeft: 2, state: "soon" });
    expect(deadlineStatus("2026-12-10", TODAY)).toMatchObject({ daysLeft: 1, state: "soon" });
    expect(deadlineStatus("2026-12-09", TODAY)).toMatchObject({ deadline: "2026-12-16", daysLeft: 0, state: "today" });
    expect(deadlineStatus("2026-12-04", TODAY)).toMatchObject({ deadline: "2026-12-11", daysLeft: -3, state: "overdue" });
  });

  it("descuenta los feriados cargados", () => {
    const holidays = new Set(["2026-12-25", "2027-01-01", "2027-01-04"]);
    expect(rosDeadline("2026-12-21")).toBe("2026-12-28");
    expect(rosDeadline("2026-12-21", holidays)).toBe("2026-12-29");
    // Año Nuevo y Reyes (trasladado al lunes 4) caen dentro del plazo.
    expect(rosDeadline("2026-12-28")).toBe("2027-01-04");
    expect(rosDeadline("2026-12-28", holidays)).toBe("2027-01-06");
  });

  it("un feriado cambia si el plazo vence hoy o ya venció", () => {
    const holidays = new Set(["2026-12-25"]);
    expect(deadlineStatus("2026-12-18", "2026-12-28")).toMatchObject({ deadline: "2026-12-25", state: "overdue" });
    expect(deadlineStatus("2026-12-18", "2026-12-28", holidays)).toMatchObject({ deadline: "2026-12-28", daysLeft: 0, state: "today" });
  });

  it("ordena los casos abiertos por la operación más antigua", () => {
    const sorted = sortOpenCases([
      item({ id: "b", operationOn: "2026-12-12" }),
      item({ id: "a", operationOn: "2026-12-01" }),
      item({ id: "c", operationOn: "2026-12-12", createdAt: "2026-12-13T10:00:00Z" })
    ]);
    expect(sorted.map((entry) => entry.id)).toEqual(["a", "b", "c"]);
  });
});

describe("anotar una operación inusual", () => {
  const base = { operationOn: "2026-12-10", attempted: false, amount: null, currency: null, signals: ["profile_mismatch"], description: "Pidió pagar todo en efectivo y no explicó" };

  it("acepta los datos mínimos", () => {
    expect(parseSuspicionInput(base, TODAY)).toEqual({
      value: { operationOn: "2026-12-10", attempted: false, amount: null, currency: null, signals: ["profile_mismatch"], description: "Pidió pagar todo en efectivo y no explicó" }
    });
  });

  it("una sola señal repetida se guarda una vez y la descripción se recorta", () => {
    const parsed = parseSuspicionInput({ ...base, signals: ["other", "other"], description: "  Algo raro en la operación  " }, TODAY);
    expect(parsed).toHaveProperty("value.signals", ["other"]);
    expect(parsed).toHaveProperty("value.description", "Algo raro en la operación");
  });

  it("exige una fecha válida y no futura", () => {
    expect(parseSuspicionInput({ ...base, operationOn: "" }, TODAY)).toEqual({ error: "Indica la fecha de la operación" });
    expect(parseSuspicionInput({ ...base, operationOn: "2026-02-30" }, TODAY)).toEqual({ error: "La fecha de la operación no es válida" });
    expect(parseSuspicionInput({ ...base, operationOn: "2026-12-17" }, TODAY)).toEqual({ error: "La fecha de la operación no puede ser futura" });
    expect(parseSuspicionInput({ ...base, operationOn: TODAY }, TODAY)).toHaveProperty("value");
  });

  it("exige describir qué llamó la atención", () => {
    expect(parseSuspicionInput({ ...base, description: "corta" }, TODAY)).toEqual({ error: "Describe qué te llamó la atención (mínimo 10 caracteres)" });
    expect(parseSuspicionInput({ ...base, description: null }, TODAY)).toHaveProperty("error");
    expect(parseSuspicionInput({ ...base, description: "x".repeat(2001) }, TODAY)).toEqual({ error: "La descripción no puede superar 2000 caracteres" });
  });

  it("rechaza una señal que no está en el catálogo", () => {
    expect(parseSuspicionInput({ ...base, signals: ["inventada"] }, TODAY)).toEqual({ error: "Una de las señales de alerta no es válida" });
  });

  it("un monto va con su moneda y se redondea a centavos", () => {
    expect(parseSuspicionInput({ ...base, amount: "1,250,000.456", currency: "DOP" }, TODAY)).toHaveProperty("value.amount", 1250000.46);
    expect(parseSuspicionInput({ ...base, amount: "100", currency: null }, TODAY)).toEqual({ error: "Elige la moneda del monto" });
    expect(parseSuspicionInput({ ...base, amount: "abc", currency: "USD" }, TODAY)).toEqual({ error: "El monto no es válido" });
    expect(parseSuspicionInput({ ...base, amount: "-5", currency: "USD" }, TODAY)).toEqual({ error: "El monto no es válido" });
    expect(parseSuspicionInput({ ...base, amount: "", currency: "USD" }, TODAY)).toHaveProperty("value.currency", null);
  });
});

describe("decisión del oficial", () => {
  const sent = { decision: "reported", reportedOn: "2026-12-14", reference: " UAF-77 ", analysis: "El perfil no justifica el monto" };

  it("acepta el ROS enviado con su acuse", () => {
    expect(parseDecisionInput(sent, TODAY)).toEqual({ value: { status: "reported", reportedOn: "2026-12-14", reference: "UAF-77", analysis: "El perfil no justifica el monto" } });
  });

  it("no reportar solo pide el análisis y descarta la fecha y el acuse", () => {
    expect(parseDecisionInput({ ...sent, decision: "dismissed" }, TODAY)).toEqual({ value: { status: "dismissed", analysis: "El perfil no justifica el monto" } });
  });

  it("siempre exige el análisis", () => {
    expect(parseDecisionInput({ ...sent, analysis: " " }, TODAY)).toEqual({ error: "Escribe el análisis que sustenta tu decisión (mínimo 5 caracteres)" });
    expect(parseDecisionInput({ ...sent, decision: "dismissed", analysis: "no" }, TODAY)).toHaveProperty("error");
  });

  it("exige una fecha de envío válida y no futura", () => {
    expect(parseDecisionInput({ ...sent, reportedOn: "" }, TODAY)).toEqual({ error: "Indica la fecha en que enviaste el ROS a la UAF" });
    expect(parseDecisionInput({ ...sent, reportedOn: "2026-13-01" }, TODAY)).toEqual({ error: "La fecha de envío no es válida" });
    expect(parseDecisionInput({ ...sent, reportedOn: "2026-12-17" }, TODAY)).toEqual({ error: "La fecha de envío no puede ser futura" });
  });

  it("rechaza una decisión desconocida y un acuse demasiado largo", () => {
    expect(parseDecisionInput({ ...sent, decision: "archivar" }, TODAY)).toEqual({ error: "Elige si el ROS se envió a la UAF o si no se reporta" });
    expect(parseDecisionInput({ ...sent, reference: "x".repeat(121) }, TODAY)).toEqual({ error: "El número de acuse no puede superar 120 caracteres" });
  });
});

describe("meses", () => {
  it("valida el formato AAAA-MM", () => {
    expect(isValidMonth("2026-11")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("2026-1")).toBe(false);
    expect(isValidMonth(undefined)).toBe(false);
  });

  it("calcula el mes anterior, también a inicios de año", () => {
    expect(previousMonth("2026-12-16")).toBe("2026-11");
    expect(previousMonth("2027-01-05")).toBe("2026-12");
  });
});

describe("reporte estadístico a la DGII (art. 30)", () => {
  it("la fecha límite descuenta los feriados de enero", () => {
    const december = [item({ reportedOn: "2026-12-12" })];
    expect(monthlyStats(december, "2026-12").deadline).toBe("2027-01-21");
    // Año Nuevo, Reyes (lunes 4), Altagracia y Duarte (lunes 25) caen dentro de los 15 días hábiles.
    expect(monthlyStats(december, "2026-12", new Set(["2027-01-01", "2027-01-04", "2027-01-21", "2027-01-25"])).deadline).toBe("2027-01-27");
  });

  it("reúne los ROS enviados en el mes con su monto, oficina y fechas, sin datos del cliente", () => {
    const stats = monthlyStats(
      [
        item({ id: "a", reportedOn: "2026-11-20", operationOn: "2026-11-18", amount: 500000, currency: "DOP" }),
        item({ id: "b", reportedOn: "2026-11-05", operationOn: "2026-11-02", amount: 16000, currency: "USD", attempted: true }),
        item({ id: "c", reportedOn: "2026-11-25", operationOn: "2026-11-24", amount: 250000.5, currency: "DOP" }),
        item({ id: "d", reportedOn: "2026-12-02" }),
        item({ id: "e", status: "dismissed", reportedOn: null }),
        item({ id: "f", status: "open", reportedOn: null })
      ],
      "2026-11"
    );
    expect(stats.rows.map((row) => row.caseId)).toEqual(["b", "a", "c"]);
    expect(stats.totals).toEqual([{ currency: "USD", amount: 16000 }, { currency: "DOP", amount: 750000.5 }]);
    expect(Object.keys(stats.rows[0]!).sort()).toEqual(["amount", "attempted", "branchName", "caseId", "currency", "operationOn", "reportedOn"]);
    expect(stats.withoutAmount).toBe(0);
  });

  it("el plazo para enviarlo es el día hábil 15 del mes siguiente", () => {
    expect(monthlyStats([item({ reportedOn: "2026-11-20" })], "2026-11").deadline).toBe("2026-12-21");
    expect(monthlyStats([item({ reportedOn: "2026-12-20" })], "2026-12").deadline).toBe("2027-01-21");
  });

  it("si en el mes no hubo ROS no hay reporte ni fecha límite", () => {
    const stats = monthlyStats([item({ status: "dismissed", reportedOn: null }), item({ reportedOn: "2026-10-30" })], "2026-11");
    expect(stats).toMatchObject({ rows: [], deadline: null, totals: [], withoutAmount: 0 });
  });

  it("avisa de los ROS del mes sin monto", () => {
    const stats = monthlyStats([item({ reportedOn: "2026-11-20", amount: null, currency: null })], "2026-11");
    expect(stats.withoutAmount).toBe(1);
    expect(stats.totals).toEqual([]);
  });
});

describe("notificación al Ministerio Público (art. 40)", () => {
  it("solo aplica con la señal del listado de la ONU", () => {
    expect(needsProsecutorNotice(["un_listed"])).toBe(true);
    expect(needsProsecutorNotice(["profile_mismatch", "un_listed"])).toBe(true);
    expect(needsProsecutorNotice(["profile_mismatch"])).toBe(false);
    expect(needsProsecutorNotice([])).toBe(false);
  });

  it("falta la notificación mientras el caso sigue vigente y sin constancia", () => {
    expect(prosecutorNoticePending(item({ status: "open", signals: ["un_listed"] }))).toBe(true);
    expect(prosecutorNoticePending(item({ status: "open", signals: ["un_listed"], prosecutorNotifiedOn: "2026-12-11" }))).toBe(false);
  });

  it("un caso descartado o sin la señal no queda pendiente", () => {
    expect(prosecutorNoticePending(item({ status: "dismissed", signals: ["un_listed"] }))).toBe(false);
    expect(prosecutorNoticePending(item({ status: "open", signals: ["profile_mismatch"] }))).toBe(false);
  });

  it("valida la constancia: fecha real, no futura, referencia corta", () => {
    expect(parseProsecutorNotice({ notifiedOn: "2026-12-11", reference: " MP-1 " }, TODAY)).toEqual({ value: { notifiedOn: "2026-12-11", reference: "MP-1" } });
    expect(parseProsecutorNotice({ notifiedOn: "2026-12-11", reference: "" }, TODAY)).toEqual({ value: { notifiedOn: "2026-12-11", reference: null } });
    expect(parseProsecutorNotice({ notifiedOn: null, reference: null }, TODAY)).toEqual({ error: "Indica la fecha en que notificaste al Ministerio Público" });
    expect(parseProsecutorNotice({ notifiedOn: "2026-02-30", reference: null }, TODAY)).toEqual({ error: "La fecha de la notificación no es válida" });
    expect(parseProsecutorNotice({ notifiedOn: "2026-12-17", reference: null }, TODAY)).toEqual({ error: "La fecha de la notificación no puede ser futura" });
    expect(parseProsecutorNotice({ notifiedOn: "2026-12-11", reference: "x".repeat(121) }, TODAY)).toEqual({ error: "La referencia no puede superar 120 caracteres" });
  });
});
