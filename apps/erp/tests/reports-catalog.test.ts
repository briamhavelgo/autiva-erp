import { describe, expect, it } from "vitest";
import { OPERATIONAL_REPORTS } from "@/lib/operational-reports";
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

  it("filters visible reports and categories by role", () => {
    expect(canViewAnyReport(null)).toBe(false);
    expect(canViewAnyReport("owner")).toBe(true);
    expect(getVisibleReports("owner")).toHaveLength(REPORTS_CATALOG.length);

    const salesReports = getVisibleReports("sales").map((r) => r.id);
    expect(salesReports).toContain("sales");
    expect(salesReports).toContain("inventory");
    expect(salesReports).toContain("consignments");
    expect(salesReports).not.toContain("profitability");
    expect(salesReports).not.toContain("receivables");

    const mechanicCategories = getVisibleReportCategories("mechanic");
    expect(mechanicCategories).toHaveLength(1);
    expect(mechanicCategories[0]?.id).toBe("inventory");
    expect(mechanicCategories[0]?.reports.map((r) => r.id)).toEqual(["inventory", "conduces"]);

    const financeReports = getVisibleReports("finance").map((r) => r.id);
    expect(financeReports).toContain("receivables");
    expect(financeReports).toContain("profitability");
    expect(financeReports).not.toContain("sales");
  });
});
