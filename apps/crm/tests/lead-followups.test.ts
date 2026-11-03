import { describe, expect, it } from "vitest";
import {
  FOLLOWUP_TYPES,
  canTransitionFollowupStatus,
  formatLocalDateKey,
  formatLocalDateTimeInput,
  getAgendaRange,
  isFollowupOverdue,
  localDateTimeToIso,
  followupTypeSchema,
  shiftAgendaDate
} from "../src/lib/lead-followups";

describe("lead follow-up types and status transitions", () => {
  it("accepts the planned activity types and rejects unknown ones", () => {
    expect(FOLLOWUP_TYPES).toEqual(["call", "visit", "test_drive", "delivery", "task"]);
    expect(followupTypeSchema.safeParse("test_drive").success).toBe(true);
    expect(followupTypeSchema.safeParse("whatsapp").success).toBe(false);
  });

  it("only allows pending follow-ups to be completed or cancelled", () => {
    expect(canTransitionFollowupStatus("pending", "completed")).toBe(true);
    expect(canTransitionFollowupStatus("pending", "cancelled")).toBe(true);
    expect(canTransitionFollowupStatus("completed", "pending")).toBe(false);
    expect(canTransitionFollowupStatus("cancelled", "completed")).toBe(false);
  });

  it("marks only past pending follow-ups as overdue", () => {
    const now = "2026-11-04T03:30:00.000Z";
    expect(isFollowupOverdue("pending", "2026-11-04T03:29:59.000Z", now)).toBe(true);
    expect(isFollowupOverdue("pending", now, now)).toBe(false);
    expect(isFollowupOverdue("completed", "2026-11-03T12:00:00.000Z", now)).toBe(false);
    expect(isFollowupOverdue("cancelled", "2026-11-03T12:00:00.000Z", now)).toBe(false);
  });
});

describe("America/Santo_Domingo calendar dates", () => {
  it("converts a browser-local datetime to and from the stored UTC instant", () => {
    const stored = localDateTimeToIso("2026-11-03T23:30");
    expect(stored).toBe("2026-11-04T03:30:00.000Z");
    expect(formatLocalDateTimeInput(stored!)).toBe("2026-11-03T23:30");
  });

  it("keeps a UTC timestamp before 04:00 on the previous Santo Domingo date", () => {
    expect(formatLocalDateKey("2026-11-04T03:30:00.000Z")).toBe("2026-11-03");
    expect(formatLocalDateKey("2026-11-04T04:00:00.000Z")).toBe("2026-11-04");
  });

  it("builds half-open local day and Monday-based week ranges as UTC", () => {
    expect(getAgendaRange("2026-11-03", "day")).toEqual({
      start: "2026-11-03T04:00:00.000Z",
      end: "2026-11-04T04:00:00.000Z"
    });
    expect(getAgendaRange("2026-11-04", "week")).toEqual({
      start: "2026-11-02T04:00:00.000Z",
      end: "2026-11-09T04:00:00.000Z"
    });
  });

  it("moves agenda navigation by the selected day or week", () => {
    expect(shiftAgendaDate("2026-11-30", 1, "week")).toBe("2026-12-07");
    expect(shiftAgendaDate("2026-11-30", -1, "day")).toBe("2026-11-29");
  });

  it("rejects invalid date-only and local datetime values", () => {
    expect(getAgendaRange("2026-02-30", "day")).toBeNull();
    expect(localDateTimeToIso("2026-02-30T09:00")).toBeNull();
    expect(localDateTimeToIso("2026-11-03 09:00")).toBeNull();
  });
});
