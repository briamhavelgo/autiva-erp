import { describe, expect, it } from "vitest";
import { buildDailyAlerts, periodLabel, previousPeriod, santoDomingoDate } from "@/lib/time-alerts";

describe("time alerts", () => {
  it("computes the previous DGII period in Santo Domingo time", () => {
    expect(previousPeriod(new Date("2026-10-21T12:00:00Z"))).toBe("202609");
    expect(previousPeriod(new Date("2026-01-15T12:00:00Z"))).toBe("202512");
    // 2026-01-01 02:00 UTC todavía es 31 de diciembre en Santo Domingo.
    expect(previousPeriod(new Date("2026-01-01T02:00:00Z"))).toBe("202511");
  });

  it("formats the local date and the period label", () => {
    expect(santoDomingoDate(new Date("2026-10-22T02:00:00Z"))).toBe("2026-10-21");
    expect(periodLabel("202609")).toBe("septiembre 2026");
  });

  it("returns no alerts when everything is healthy", () => {
    expect(
      buildDailyAlerts({
        date: "2026-10-21",
        period: "202609",
        overdue: [],
        lowStock: { available: 10, threshold: 3 },
        aged: { count: 0, days: 60 },
        missingFiscal: []
      })
    ).toEqual([]);
  });

  it("adds e-CF readiness alerts", () => {
    const alerts = buildDailyAlerts({
      date: "2026-10-21",
      period: "202609",
      overdue: [],
      lowStock: { available: 10, threshold: 3 },
      aged: { count: 0, days: 60 },
      missingFiscal: [],
      ecf: {
        enabled: true,
        certificateValidTo: "2026-11-01",
        sequences: [{ type: "E31", remaining: 4, expiresAt: "2027-01-01" }],
        b17: { remaining: 2, validUntil: "2027-01-01" }
      }
    });

    expect(alerts.map((alert) => alert.type)).toEqual(["ecf_certificate_expiring", "ecf_sequence_low", "b17_sequence_low"]);
    expect(alerts[0]?.link).toBe("/settings");
    expect(alerts[2]?.link).toBe("/impuestos/609");
    expect(alerts.every((alert) => alert.dedupe_key.endsWith("2026-10-21"))).toBe(true);
  });

  it("builds one alert per issue with a per-day dedupe key", () => {
    const alerts = buildDailyAlerts({
      date: "2026-10-21",
      period: "202609",
      overdue: [
        { currency: "DOP", count: 2, amount: 1500 },
        { currency: "USD", count: 1, amount: 300 }
      ],
      lowStock: { available: 2, threshold: 3 },
      aged: { count: 4, days: 60 },
      missingFiscal: ["606", "607"]
    });

    expect(alerts.map((alert) => alert.type)).toEqual(["cxc_overdue", "low_stock", "aged_inventory", "fiscal_pending"]);
    expect(alerts[0]!.title).toContain("3 cuota");
    expect(alerts[0]!.body).toContain("DOP");
    expect(alerts[3]!.body).toContain("606, 607");
    expect(alerts.every((alert) => alert.dedupe_key.endsWith("2026-10-21"))).toBe(true);
  });
});
