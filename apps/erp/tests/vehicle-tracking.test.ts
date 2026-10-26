import { describe, expect, it } from "vitest";
import {
  isImportSource,
  latestTrackingStage,
  nextTrackingStage,
  stagesForSource,
  statusForStage
} from "../src/lib/vehicle-tracking";

describe("vehicle tracking", () => {
  it("returns the first pending stage in lifecycle order", () => {
    expect(nextTrackingStage([])).toBe("acquisition");
    expect(nextTrackingStage(["acquisition", "shipping"])).toBe("customs");
    expect(
      nextTrackingStage(["acquisition", "shipping", "customs", "taxes_paid", "arrival", "inspection", "ready_for_sale"])
    ).toBeNull();
  });

  it("skips import-only stages for local purchases", () => {
    expect(isImportSource("dealer_purchase")).toBe(false);
    expect(isImportSource("purchase")).toBe(true);
    expect(stagesForSource("dealer_purchase")).toEqual([
      "acquisition",
      "arrival",
      "inspection",
      "ready_for_sale"
    ]);
    expect(nextTrackingStage(["acquisition"], "dealer_purchase")).toBe("arrival");
  });

  it("maps each stage to the vehicle status", () => {
    expect(statusForStage("in_transit", "acquisition")).toBe("in_transit");
    expect(statusForStage("in_transit", "taxes_paid")).toBe("in_transit");
    expect(statusForStage("in_transit", "arrival")).toBe("in_stock");
    expect(statusForStage("in_stock", "ready_for_sale")).toBe("available");
  });

  it("never regresses a vehicle that is already further along", () => {
    expect(statusForStage("available", "acquisition")).toBe("available");
    expect(statusForStage("available", "acquisition", "dealer_purchase")).toBe("available");
    expect(statusForStage("in_transit", "acquisition", "dealer_purchase")).toBe("in_stock");
  });

  it("never overrides operational statuses", () => {
    expect(statusForStage("sold", "ready_for_sale")).toBe("sold");
    expect(statusForStage("reserved", "arrival")).toBe("reserved");
    expect(statusForStage("in_repair", "inspection")).toBe("in_repair");
    expect(statusForStage("lost", "ready_for_sale")).toBe("lost");
  });

  it("finds the latest recorded stage regardless of input order", () => {
    expect(latestTrackingStage(["customs", "acquisition"])).toBe("customs");
    expect(latestTrackingStage(["ready_for_sale", "arrival"])).toBe("ready_for_sale");
    expect(latestTrackingStage([])).toBeNull();
  });
});
