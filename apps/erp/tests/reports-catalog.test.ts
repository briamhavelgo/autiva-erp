import { describe, expect, it } from "vitest";
import { OPERATIONAL_REPORTS } from "@/lib/operational-reports";
import { resolvePermissions } from "@/lib/effective-permissions";
import {
  REPORTS_CATALOG,
  canViewAnyReport,
  getVisibleReportCategories,
  getVisibleReports
} from "@/lib/reports-catalog";

describe("reports catalog", () => {
  it("covers all operational reports and profitability without duplicates", () => {
    const ids = REPORTS_CATALOG.map((item) => item.id);
    const hrefs = REPORTS_CATALOG.map((item) => item.href);

    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(hrefs).size).toBe(hrefs.length);

    for (const key of Object.keys(OPERATIONAL_REPORTS)) {
      expect(ids).toContain(key);
    }
    expect(ids).toContain("profitability");
  });

  it("keeps report URLs aligned with their catalog and operational report keys", () => {
    for (const report of REPORTS_CATALOG) {
      const segment = report.href.slice(report.href.lastIndexOf("/") + 1);

      expect(segment).toBe(report.id);
      if (report.id !== "profitability") {
        expect(Object.hasOwn(OPERATIONAL_REPORTS, segment)).toBe(true);
      }
    }
  });

  it("filters visible reports and categories by permissions", () => {
    expect(canViewAnyReport(resolvePermissions(null))).toBe(false);
    expect(canViewAnyReport(resolvePermissions("owner"))).toBe(true);
    expect(getVisibleReports(resolvePermissions("owner"))).toHaveLength(REPORTS_CATALOG.length);

    const salesReports = getVisibleReports(resolvePermissions("sales")).map((r) => r.id);
    expect(salesReports).toContain("sales");
    expect(salesReports).toContain("inventory");
    expect(salesReports).toContain("consignments");
    expect(salesReports).not.toContain("profitability");
    expect(salesReports).not.toContain("receivables");

    const mechanicCategories = getVisibleReportCategories(resolvePermissions("mechanic"));
    expect(mechanicCategories).toHaveLength(1);
    expect(mechanicCategories[0]?.id).toBe("inventory");
    expect(mechanicCategories[0]?.reports.map((r) => r.id)).toEqual(["inventory", "conduces"]);

    const financeReports = getVisibleReports(resolvePermissions("finance")).map((r) => r.id);
    expect(financeReports).toContain("receivables");
    expect(financeReports).toContain("profitability");
    expect(financeReports).not.toContain("sales");
  });
});

describe("reports catalog with per-user permissions", () => {
  it("hides the finance reports of a user whose finance view was removed", () => {
    const permissions = resolvePermissions("finance", { "finance.view": false });
    expect(getVisibleReports(permissions)).toHaveLength(0);
    expect(canViewAnyReport(permissions)).toBe(false);
  });

  it("shows receivables to a user granted finance without losing sales reports", () => {
    const permissions = resolvePermissions("sales", { "finance.view": true });
    const ids = getVisibleReports(permissions).map((r) => r.id);
    expect(ids).toContain("receivables");
    expect(ids).toContain("sales");
  });
});
