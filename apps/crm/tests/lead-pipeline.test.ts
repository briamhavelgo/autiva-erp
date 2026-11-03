import { describe, expect, it } from "vitest";
import {
  buildLeadStageUpdate,
  canManageLeadPipeline,
  DEFAULT_LEAD_STAGES,
  leadStageKeySchema,
  leadStageLabelSchema,
  leadStagePositionSchema,
  uniqueLeadStageKey
} from "../src/lib/lead-pipeline";

function transitionPatch(input: Parameters<typeof buildLeadStageUpdate>[0]) {
  const result = buildLeadStageUpdate(input);
  if ("error" in result) throw new Error(result.error);
  return result.patch;
}

describe("default lead pipeline", () => {
  it("preserves every existing stage key and its stable outcome category", () => {
    expect(DEFAULT_LEAD_STAGES.map(({ stage_key, category }) => [stage_key, category])).toEqual([
      ["new", "open"],
      ["contacted", "open"],
      ["qualified", "open"],
      ["proposal", "open"],
      ["negotiation", "open"],
      ["won", "won"],
      ["lost", "lost"]
    ]);
  });
});

describe("lead pipeline permissions and validation", () => {
  it.each(["owner", "admin", "manager"])("allows %s to manage stages", (role) => {
    expect(canManageLeadPipeline(role)).toBe(true);
  });

  it.each(["sales", "finance", "viewer", null, undefined])("does not allow %s to manage stages", (role) => {
    expect(canManageLeadPipeline(role)).toBe(false);
  });

  it("accepts safe stage keys, labels and positions only", () => {
    expect(leadStageKeySchema.safeParse("custom-2").success).toBe(true);
    expect(leadStageKeySchema.safeParse("Bad Stage").success).toBe(false);
    expect(leadStageLabelSchema.safeParse("  Prueba de manejo  ").data).toBe("Prueba de manejo");
    expect(leadStageLabelSchema.safeParse(" ").success).toBe(false);
    expect(leadStagePositionSchema.safeParse("20").data).toBe(20);
    expect(leadStagePositionSchema.safeParse("1.5").success).toBe(false);
  });

  it("creates stable unique keys from editable Spanish stage labels", () => {
    expect(uniqueLeadStageKey("  Prueba de manejo ", [])).toBe("prueba-de-manejo");
    expect(uniqueLeadStageKey("Ganó", ["gano"])).toBe("gano-2");
  });
});

describe("lead stage transitions", () => {
  const now = "2026-11-03T16:00:00.000Z";

  it("requires a reason before a lead enters a lost stage", () => {
    expect(buildLeadStageUpdate({
      stageKey: "lost",
      category: "lost",
      currentCategory: "open",
      wonAt: null,
      lostReason: null,
      lossReason: " ",
      now
    })).toEqual({ error: "Indica un motivo de pérdida." });
  });

  it("stores the loss reason and clears a previous win date", () => {
    expect(transitionPatch({
      stageKey: "lost",
      category: "lost",
      currentCategory: "open",
      wonAt: now,
      lostReason: null,
      lossReason: "  Compró en otro concesionario  ",
      now
    })).toEqual({ stage: "lost", won_at: null, lost_reason: "Compró en otro concesionario" });
  });

  it("retains the original reason when moving between lost stages", () => {
    expect(transitionPatch({
      stageKey: "custom-lost",
      category: "lost",
      currentCategory: "lost",
      wonAt: null,
      lostReason: "No respondió",
      lossReason: "",
      now
    })).toEqual({ stage: "custom-lost", won_at: null, lost_reason: "No respondió" });
  });

  it("records a win and reopens a lead without stale outcome fields", () => {
    expect(transitionPatch({
      stageKey: "won",
      category: "won",
      currentCategory: "open",
      wonAt: null,
      lostReason: null,
      lossReason: "",
      now
    })).toEqual({ stage: "won", won_at: now, lost_reason: null });

    expect(transitionPatch({
      stageKey: "contacted",
      category: "open",
      currentCategory: "won",
      wonAt: now,
      lostReason: null,
      lossReason: "",
      now
    })).toEqual({ stage: "contacted", won_at: null, lost_reason: null });
  });

  it("keeps the original win date while moving between won stages", () => {
    const wonAt = "2026-10-30T15:00:00.000Z";
    expect(transitionPatch({
      stageKey: "custom-won",
      category: "won",
      currentCategory: "won",
      wonAt,
      lostReason: null,
      lossReason: "",
      now
    })).toEqual({ stage: "custom-won", won_at: wonAt, lost_reason: null });
  });
});
