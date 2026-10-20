import { describe, expect, it } from "vitest";
import { fmtDate } from "@/lib/format";

describe("fmtDate", () => {
  it("keeps the calendar day of date-only values regardless of the timezone", () => {
    expect(fmtDate("2026-10-05")).toContain("5");
    expect(fmtDate("2026-10-05")).not.toContain("4");
  });

  it("formats timestamps and empty values", () => {
    expect(fmtDate("2026-10-14T17:54:59.454673+00:00")).toContain("2026");
    expect(fmtDate(null)).toBe("-");
  });
});
