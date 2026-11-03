import { describe, expect, it } from "vitest";
import { buildLeadDashboardMonths, summarizeLeadOutcomes } from "../src/lib/lead-dashboard";

const stages = [
  { stage_key: "qualified", category: "open" },
  { stage_key: "won", category: "won" },
  { stage_key: "won_review", category: "won" },
  { stage_key: "lost", category: "lost" }
] as const;

describe("CRM dashboard summaries", () => {
  it("uses six local calendar months in Santo Domingo time across a UTC month boundary", () => {
    const months = buildLeadDashboardMonths(new Date("2026-11-01T02:00:00.000Z"));
    expect(months.map(({ key }) => key)).toEqual(["2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10"]);
    expect(months[5]).toMatchObject({ start: "2026-10-01T04:00:00.000Z", end: "2026-11-01T04:00:00.000Z" });
  });

  it("counts only transitions into won/lost categories by local month, never money", () => {
    const months = buildLeadDashboardMonths(new Date("2026-11-01T02:00:00.000Z"));
    const results = summarizeLeadOutcomes(months, [
      { created_at: "2026-10-01T04:01:00.000Z", old_stage: "qualified", new_stage: "won" },
      { created_at: "2026-10-02T04:01:00.000Z", old_stage: "won", new_stage: "won_review" },
      { created_at: "2026-10-03T04:01:00.000Z", old_stage: "won_review", new_stage: "qualified" },
      { created_at: "2026-10-04T04:01:00.000Z", old_stage: "qualified", new_stage: "lost" },
      { created_at: "2026-09-12T10:00:00.000Z", old_stage: "lost", new_stage: "won" },
      { created_at: "2026-11-01T03:59:00.000Z", old_stage: "qualified", new_stage: "won" },
      { created_at: "2026-11-01T04:00:00.000Z", old_stage: "qualified", new_stage: "lost" }
    ], stages);

    expect(results.find(({ key }) => key === "2026-09")).toMatchObject({ won: 1, lost: 0 });
    expect(results.find(({ key }) => key === "2026-10")).toMatchObject({ won: 2, lost: 1 });
    expect(results.find(({ key }) => key === "2026-10")).not.toHaveProperty("amount");
  });
});
