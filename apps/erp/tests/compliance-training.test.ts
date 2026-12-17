import { describe, expect, it } from "vitest";
import {
  buildTrainingAlerts,
  computeTrainingStatus,
  defaultTrainingSettings,
  parseTrainingInput,
  parseTrainingRemovalReason,
  parseTrainingSettings,
  TRAINING_TOPICS,
  TRAINING_TOPIC_LABELS,
  trainingRoleLabel,
  type TrainingFields,
  type TrainingPerson,
  type TrainingSession
} from "@/lib/compliance-training";

const TODAY = "2026-12-16";
const ID_A = "fb111111-1111-4111-8111-111111111130";

function fields(overrides: Partial<TrainingFields> = {}): TrainingFields {
  return {
    heldOn: "2026-03-10",
    topic: "Introducción a la prevención de lavado",
    kind: "general",
    modality: "talk",
    location: "internal",
    hours: "2.5",
    trainerName: "Lic. Capacitador Demo",
    trainerCredential: "Certificación CAMS y 5 años de experiencia",
    topics: ["kyc", "ros"],
    notes: null,
    attendeeProfileIds: [ID_A],
    attendeeNames: "",
    ...overrides
  };
}

describe("registro de una capacitación", () => {
  it("acepta una capacitación completa y normaliza los textos", () => {
    const parsed = parseTrainingInput(fields({ topic: "  Tema   con   espacios  ", notes: "  Nota  ", attendeeNames: "Ana Pérez\n\n  Luis  Gómez \nana pérez" }), TODAY);
    expect("value" in parsed && parsed.value).toMatchObject({
      heldOn: "2026-03-10",
      topic: "Tema con espacios",
      kind: "general",
      hours: 2.5,
      notes: "Nota",
      attendeeProfileIds: [ID_A],
      attendeeNames: ["Ana Pérez", "Luis Gómez"]
    });
  });

  it("acepta la coma decimal y descarta temas desconocidos", () => {
    const parsed = parseTrainingInput(fields({ hours: "1,5", topics: ["kyc", "astrologia", "kyc"] }), TODAY);
    expect("value" in parsed && parsed.value).toMatchObject({ hours: 1.5, topics: ["kyc"] });
  });

  it.each([
    [{ heldOn: "2026-02-30" }, "fecha"],
    [{ heldOn: "2026-12-17" }, "futura"],
    [{ heldOn: "2017-12-31" }, "anteriores a 2018"],
    [{ topic: "ab" }, "tema"],
    [{ kind: "otro" }, "general o especializada"],
    [{ modality: "yoga" }, "modalidad"],
    [{ location: "luna" }, "dentro o fuera"],
    [{ hours: "0" }, "horas"],
    [{ hours: "100" }, "horas"],
    [{ hours: "1.25" }, "un solo decimal"],
    [{ trainerName: "x" }, "capacitador"],
    [{ trainerCredential: "" }, "acredita"],
    [{ notes: "x" }, "notas"],
    [{ attendeeProfileIds: ["no-es-uuid"] }, "asistentes no es válido"],
    [{ attendeeProfileIds: [], attendeeNames: "" }, "quiénes asistieron"],
    [{ attendeeNames: "x" }, "Cada nombre"]
  ] satisfies Array<[Partial<TrainingFields>, string]>)("rechaza %j", (override, text) => {
    const parsed = parseTrainingInput(fields(override), TODAY);
    expect("error" in parsed && parsed.error.toLowerCase()).toContain(text.toLowerCase());
  });

  it("limita las personas sin usuario por capacitación", () => {
    const names = Array.from({ length: 61 }, (_, index) => `Persona ${index + 10}`).join("\n");
    const parsed = parseTrainingInput(fields({ attendeeProfileIds: [], attendeeNames: names }), TODAY);
    expect("error" in parsed && parsed.error).toContain("hasta 60");
  });

  it("solo asistentes sin usuario también es válido", () => {
    const parsed = parseTrainingInput(fields({ attendeeProfileIds: [], attendeeNames: "Recepcionista" }), TODAY);
    expect("value" in parsed && parsed.value.attendeeNames).toEqual(["Recepcionista"]);
  });

  it("el motivo para quitar tiene entre 5 y 300 caracteres", () => {
    expect(parseTrainingRemovalReason("Se registró dos veces")).toEqual({ value: "Se registró dos veces" });
    expect(parseTrainingRemovalReason("no")).toHaveProperty("error");
    expect(parseTrainingRemovalReason("x".repeat(301))).toHaveProperty("error");
  });

  it("todos los temas de la Norma tienen nombre", () => {
    for (const topic of TRAINING_TOPICS) expect(TRAINING_TOPIC_LABELS[topic]).toBeTruthy();
  });
});

describe("ajustes de capacitación", () => {
  it("por defecto son los de la Norma: 12 horas, una capacitación general y el personal de contacto con el cliente", () => {
    expect(defaultTrainingSettings()).toEqual({ officerMinHours: 12, generalMinPerYear: 1, staffRoles: ["owner", "admin", "manager", "sales", "finance", "service"] });
  });

  it("valida horas, cantidad y roles", () => {
    expect(parseTrainingSettings({ officerMinHours: "16", generalMinPerYear: "2", staffRoles: ["sales", "sales", "jefe"] })).toEqual({
      value: { officerMinHours: 16, generalMinPerYear: 2, staffRoles: ["sales"] }
    });
    expect(parseTrainingSettings({ officerMinHours: "12,5", generalMinPerYear: "1", staffRoles: [] })).toEqual({
      value: { officerMinHours: 12.5, generalMinPerYear: 1, staffRoles: [] }
    });
    for (const bad of [
      { officerMinHours: "11.9", generalMinPerYear: "1", staffRoles: [] },
      { officerMinHours: "0", generalMinPerYear: "1", staffRoles: [] },
      { officerMinHours: "12", generalMinPerYear: "0", staffRoles: [] },
      { officerMinHours: "201", generalMinPerYear: "1", staffRoles: [] },
      { officerMinHours: "12.25", generalMinPerYear: "1", staffRoles: [] },
      { officerMinHours: "", generalMinPerYear: "1", staffRoles: [] },
      { officerMinHours: "12", generalMinPerYear: "1.5", staffRoles: [] },
      { officerMinHours: "12", generalMinPerYear: "13", staffRoles: [] },
      { officerMinHours: "12", generalMinPerYear: "", staffRoles: [] }
    ]) {
      expect(parseTrainingSettings(bad)).toHaveProperty("error");
    }
  });

  it("nombra los roles", () => {
    expect(trainingRoleLabel("sales")).toBe("Ventas");
    expect(trainingRoleLabel("raro")).toBe("raro");
  });
});

const people: TrainingPerson[] = [
  { id: "p-owner", fullName: "Dueño Demo", role: "owner" },
  { id: "p-manager", fullName: "Gerente Demo", role: "manager" },
  { id: "p-sales", fullName: "Vendedor Demo", role: "sales" },
  { id: "p-mech", fullName: "Mecánico Demo", role: "mechanic" }
];

function session(overrides: Partial<TrainingSession> & Pick<TrainingSession, "id">): TrainingSession {
  return { heldOn: "2026-03-10", kind: "general", hours: 2, attendeeProfileIds: [], ...overrides };
}

describe("estado anual de la capacitación", () => {
  const settings = defaultTrainingSettings();

  it("sin capacitaciones nadie cumple y el mecánico no cuenta como personal", () => {
    const status = computeTrainingStatus({ year: 2026, sessions: [], personnel: people, officerProfileId: "p-manager", settings });
    expect(status.staffTotal).toBe(3);
    expect(status.staffCovered).toBe(0);
    expect(status.officer).toMatchObject({ designated: true, hours: 0, minHours: 12, ok: false, fullName: "Gerente Demo" });
    expect(status.complete).toBe(false);
  });

  it("cuenta a quien asistió a una capacitación general del año y ordena primero a quien falta", () => {
    const status = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", attendeeProfileIds: ["p-sales", "p-mech"] })],
      personnel: people,
      officerProfileId: null,
      settings
    });
    expect(status.staffCovered).toBe(1);
    expect(status.staff.map((row) => [row.fullName, row.ok])).toEqual([
      ["Dueño Demo", false],
      ["Gerente Demo", false],
      ["Vendedor Demo", true]
    ]);
  });

  it("la capacitación de otro año no cuenta", () => {
    const status = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", heldOn: "2025-12-31", attendeeProfileIds: ["p-sales"] }), session({ id: "s2", heldOn: "2027-01-01", attendeeProfileIds: ["p-sales"] })],
      personnel: people,
      officerProfileId: null,
      settings
    });
    expect(status.staffCovered).toBe(0);
  });

  it("una capacitación especializada no sustituye la general del personal", () => {
    const status = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", kind: "specialized", hours: 12, attendeeProfileIds: ["p-manager"] })],
      personnel: people,
      officerProfileId: "p-manager",
      settings
    });
    expect(status.staff.find((row) => row.id === "p-manager")?.ok).toBe(false);
    expect(status.officer).toMatchObject({ hours: 12, ok: true });
  });

  it("suma las horas especializadas del oficial y exige el mínimo del concesionario", () => {
    const sessions = [
      session({ id: "s1", kind: "specialized", hours: 8, attendeeProfileIds: ["p-manager"] }),
      session({ id: "s2", kind: "specialized", hours: 3.5, attendeeProfileIds: ["p-manager", "p-owner"] }),
      session({ id: "s3", kind: "general", hours: 4, attendeeProfileIds: ["p-manager"] })
    ];
    const base = { year: 2026, sessions, personnel: people, officerProfileId: "p-manager" };
    const short = computeTrainingStatus({ ...base, settings });
    expect(short.officer).toMatchObject({ hours: 11.5, ok: false });
    const higher = computeTrainingStatus({ ...base, sessions: [...sessions, session({ id: "s4", kind: "specialized", hours: 0.5, attendeeProfileIds: ["p-manager"] })], settings: { ...settings, officerMinHours: 16, generalMinPerYear: 2 } });
    expect(higher.officer).toMatchObject({ hours: 12, minHours: 16, ok: false });
    expect(higher.staff.find((row) => row.id === "p-manager")).toMatchObject({ generalCount: 1, required: 2, ok: false });
  });

  it("un oficial que ya no es personal activo no cuenta como designado", () => {
    const status = computeTrainingStatus({ year: 2026, sessions: [], personnel: people.filter((person) => person.id !== "p-manager"), officerProfileId: "p-manager", settings });
    expect(status.officer.designated).toBe(false);
  });

  it("está completo cuando todo el personal asistió y el oficial llegó a sus horas", () => {
    const status = computeTrainingStatus({
      year: 2026,
      sessions: [
        session({ id: "s1", attendeeProfileIds: ["p-owner", "p-manager", "p-sales"] }),
        session({ id: "s2", kind: "specialized", hours: 12, attendeeProfileIds: ["p-manager"] })
      ],
      personnel: people,
      officerProfileId: "p-manager",
      settings
    });
    expect(status.complete).toBe(true);
  });

  it("usa los mínimos aunque existan ajustes anteriores en cero", () => {
    const status = computeTrainingStatus({ year: 2026, sessions: [], personnel: people, officerProfileId: "p-manager", settings: { ...settings, generalMinPerYear: 0, officerMinHours: 0 } });
    expect(status.staffCovered).toBe(0);
    expect(status.staff.every((row) => row.required === 1)).toBe(true);
    expect(status.officer).toMatchObject({ hours: 0, minHours: 12, ok: false });
    expect(status.complete).toBe(false);
    expect(buildTrainingAlerts(status, TODAY)).toHaveLength(1);
  });

  it.each([null, "p-manager"])("no completa el año si el vínculo del oficial no resuelve a un usuario activo (%s)", (officerProfileId) => {
    const status = computeTrainingStatus({
      year: 2026,
      sessions: [
        session({ id: "s1", attendeeProfileIds: ["p-sales"] }),
        session({ id: "s2", kind: "specialized", hours: 12, attendeeProfileIds: ["p-manager"] })
      ],
      personnel: people.filter((person) => person.id === "p-sales"),
      officerProfileId,
      settings
    });
    expect(status.staffCovered).toBe(1);
    expect(status.officer).toMatchObject({ designated: false, hours: 0, ok: false });
    expect(status.complete).toBe(false);
    const alerts = buildTrainingAlerts(status, TODAY);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.body).toContain("sin un oficial vinculado a un usuario activo");
    expect(alerts[0]?.body).not.toContain("le faltan 12 h");
  });
});

describe("avisos de capacitación", () => {
  const settings = defaultTrainingSettings();
  const pending = computeTrainingStatus({ year: 2026, sessions: [], personnel: people, officerProfileId: "p-manager", settings });

  it("avisa desde octubre y una vez al mes", () => {
    expect(buildTrainingAlerts(pending, "2026-09-30")).toEqual([]);
    const oct = buildTrainingAlerts(pending, "2026-10-01");
    const dec = buildTrainingAlerts(pending, "2026-12-16");
    expect(oct).toHaveLength(1);
    expect(oct[0]?.dedupe_key).toBe("training-year:2026:10");
    expect(dec[0]?.dedupe_key).toBe("training-year:2026:12");
    expect(buildTrainingAlerts(pending, "2026-12-01")[0]?.dedupe_key).toBe("training-year:2026:12");
  });

  it("resume lo que falta sin nombrar a nadie", () => {
    const alert = buildTrainingAlerts(pending, TODAY)[0];
    expect(alert).toMatchObject({ type: "training_year_pending", link: "/compliance/training", app: "erp" });
    expect(alert?.body).toContain("3 personas del personal sin la capacitación general");
    expect(alert?.body).toContain("al oficial de cumplimiento le faltan 12 h");
    expect(alert?.body).not.toMatch(/Demo/);
  });

  it("no avisa si el año ya está completo ni si el estado es de otro año", () => {
    const done = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", attendeeProfileIds: ["p-owner", "p-manager", "p-sales"] }), session({ id: "s2", kind: "specialized", hours: 12, attendeeProfileIds: ["p-manager"] })],
      personnel: people,
      officerProfileId: "p-manager",
      settings
    });
    expect(buildTrainingAlerts(done, TODAY)).toEqual([]);
    expect(buildTrainingAlerts({ ...pending, year: 2025 }, TODAY)).toEqual([]);
  });

  it("avisa solo del oficial o solo del personal según lo que falte", () => {
    const onlyOfficer = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", attendeeProfileIds: ["p-owner", "p-manager", "p-sales"] }), session({ id: "s2", kind: "specialized", hours: 4.5, attendeeProfileIds: ["p-manager"] })],
      personnel: people,
      officerProfileId: "p-manager",
      settings
    });
    const alert = buildTrainingAlerts(onlyOfficer, TODAY)[0];
    expect(alert?.body).toContain("le faltan 7.5 h");
    expect(alert?.body).not.toContain("del personal");

    const onlyStaff = computeTrainingStatus({
      year: 2026,
      sessions: [session({ id: "s1", kind: "specialized", hours: 12, attendeeProfileIds: ["p-manager"] })],
      personnel: people,
      officerProfileId: "p-manager",
      settings
    });
    const staffAlert = buildTrainingAlerts(onlyStaff, TODAY)[0];
    expect(staffAlert?.body).toContain("personas del personal");
    expect(staffAlert?.body).not.toContain("oficial");
  });
});
