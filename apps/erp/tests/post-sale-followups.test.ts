import { describe, expect, it } from "vitest";
import { attemptsLeft, followupAttemptSchema, followupTiming } from "../src/lib/post-sale-followups";

const base = {
  followup_id: "11111111-1111-4111-8111-111111111111",
  outcome: "answered",
  notes: "",
  experience_comment: "Muy buena",
  had_mechanical_failure: "no",
  failure_details: "",
  failure_reported: "",
  response_time_ok: "yes",
  suggestions: ""
};

describe("followupAttemptSchema", () => {
  it("un cliente que no contesta no necesita encuesta", () => {
    const parsed = followupAttemptSchema.parse({ ...base, outcome: "no_answer", notes: " Buzón de voz ", experience_comment: "" });
    expect(parsed).toEqual({ followup_id: base.followup_id, outcome: "no_answer", notes: "Buzón de voz", survey: null });
  });

  it("acepta la encuesta completa sin falla", () => {
    const parsed = followupAttemptSchema.parse(base);
    expect(parsed.survey).toEqual({
      experience_comment: "Muy buena",
      had_mechanical_failure: false,
      failure_details: null,
      failure_reported: null,
      response_time_ok: true,
      suggestions: null
    });
  });

  it("si hubo falla exige el detalle y si se reportó", () => {
    const withFailure = { ...base, had_mechanical_failure: "yes", failure_details: "Ruido en la suspensión", failure_reported: "no" };
    expect(followupAttemptSchema.parse(withFailure).survey).toMatchObject({
      had_mechanical_failure: true, failure_details: "Ruido en la suspensión", failure_reported: false
    });
    expect(followupAttemptSchema.safeParse({ ...withFailure, failure_details: "" }).success).toBe(false);
    expect(followupAttemptSchema.safeParse({ ...withFailure, failure_reported: "" }).success).toBe(false);
  });

  it.each([
    [{ outcome: "tal vez" }, "contestó"],
    [{ experience_comment: "  " }, "experiencia"],
    [{ had_mechanical_failure: "" }, "falla mecánica"],
    [{ response_time_ok: "" }, "tiempo de respuesta"],
    [{ followup_id: "x" }, "inválido"]
  ])("rechaza %j", (override, fragment) => {
    const result = followupAttemptSchema.safeParse({ ...base, ...override });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain(fragment);
  });
});

describe("followupTiming", () => {
  it("distingue lo próximo, lo de hoy y lo atrasado", () => {
    expect(followupTiming("2026-12-05", "2026-12-01")).toEqual({ kind: "upcoming", days: 4 });
    expect(followupTiming("2026-12-01", "2026-12-01")).toEqual({ kind: "due" });
    expect(followupTiming("2026-11-28", "2026-12-01")).toEqual({ kind: "overdue", days: 3 });
  });

  it("cuenta los intentos que quedan de tres", () => {
    expect(attemptsLeft(0)).toBe(3);
    expect(attemptsLeft(2)).toBe(1);
    expect(attemptsLeft(3)).toBe(0);
  });
});
