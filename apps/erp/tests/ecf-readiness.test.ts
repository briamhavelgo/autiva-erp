import { describe, expect, it } from "vitest";
import { buildEcfReadinessWarnings } from "@/lib/ecf-readiness";

describe("ecf readiness", () => {
  it("returns no warnings when e-CF is healthy", () => {
    expect(
      buildEcfReadinessWarnings(
        {
          enabled: true,
          mandatoryAt: "2026-12-01",
          certificateValidTo: "2027-06-01T00:00:00.000Z",
          sequences: [{ type: "E31", remaining: 100, expiresAt: "2027-06-01" }],
          b17: { remaining: 100, validUntil: "2027-06-01" }
        },
        "2026-10-26"
      )
    ).toEqual([]);
  });

  it("does nothing when e-CF is disabled and has no mandatory date", () => {
    expect(
      buildEcfReadinessWarnings(
        {
          enabled: false,
          certificateValidTo: "2026-01-01",
          sequences: [{ type: "E31", remaining: 1 }]
        },
        "2026-10-26"
      )
    ).toEqual([]);
  });

  it("warns before the mandatory e-CF cutover", () => {
    const [warning] = buildEcfReadinessWarnings(
      { enabled: false, mandatoryAt: "2026-11-10" },
      "2026-10-26"
    );

    expect(warning?.code).toBe("ecf_mandatory_upcoming");
    expect(warning?.tone).toBe("warning");
    expect(warning?.message).toContain("2026-11-10");
    expect(warning?.message).toContain("15 días");
  });

  it("blocks the message when the mandatory cutover already passed", () => {
    const [warning] = buildEcfReadinessWarnings(
      { enabled: false, mandatoryAt: "2026-10-20" },
      "2026-10-26"
    );

    expect(warning?.code).toBe("ecf_mandatory_overdue");
    expect(warning?.tone).toBe("destructive");
    expect(warning?.message).toContain("bloqueada");
  });

  it("warns when the e-CF certificate expires soon", () => {
    const [warning] = buildEcfReadinessWarnings(
      { enabled: true, certificateValidTo: "2026-11-10T00:00:00.000Z" },
      "2026-10-26"
    );

    expect(warning?.code).toBe("ecf_certificate_expiring");
    expect(warning?.tone).toBe("warning");
    expect(warning?.message).toContain("15 días");
  });

  it("marks an expired e-CF certificate as destructive", () => {
    const [warning] = buildEcfReadinessWarnings(
      { enabled: true, certificateValidTo: "2026-10-20T00:00:00.000Z" },
      "2026-10-26"
    );

    expect(warning?.code).toBe("ecf_certificate_expired");
    expect(warning?.tone).toBe("destructive");
    expect(warning?.message).toContain("2026-10-20");
  });

  it("warns when an e-CF range is low", () => {
    const [warning] = buildEcfReadinessWarnings(
      { enabled: true, sequences: [{ type: "E31", remaining: 5, expiresAt: "2027-01-01" }] },
      "2026-10-26"
    );

    expect(warning?.code).toBe("ecf_sequence_low");
    expect(warning?.tone).toBe("warning");
    expect(warning?.message).toContain("5 comprobantes");
    expect(warning?.message).toContain("E31");
  });

  it("uses the expired message instead of duplicating a low-range warning", () => {
    const warnings = buildEcfReadinessWarnings(
      { enabled: true, sequences: [{ type: "E32", remaining: 2, expiresAt: "2026-10-20" }] },
      "2026-10-26"
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe("ecf_sequence_expired");
    expect(warnings[0]?.tone).toBe("destructive");
  });

  it("warns when B17 is low or expired even if e-CF is disabled", () => {
    const low = buildEcfReadinessWarnings(
      { enabled: false, b17: { remaining: 0, validUntil: "2027-01-01" } },
      "2026-10-26"
    );
    expect(low[0]?.code).toBe("b17_sequence_low");
    expect(low[0]?.message).toContain("0 comprobantes");
    expect(low[0]?.link).toBe("/impuestos/609");

    const expired = buildEcfReadinessWarnings(
      { enabled: false, b17: { remaining: 20, validUntil: "2026-10-20" } },
      "2026-10-26"
    );
    expect(expired[0]?.code).toBe("b17_sequence_expired");
    expect(expired[0]?.tone).toBe("destructive");
  });

  it("ignores invalid dates and clamps negative remaining counts", () => {
    const warnings = buildEcfReadinessWarnings(
      {
        enabled: true,
        certificateValidTo: "not-a-date",
        sequences: [{ type: "E33", remaining: -4, expiresAt: null }]
      },
      "2026-10-26"
    );

    expect(warnings).toHaveLength(1);
    expect(warnings[0]?.code).toBe("ecf_sequence_low");
    expect(warnings[0]?.message).toContain("0 comprobantes");
  });
});
