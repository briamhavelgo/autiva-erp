import { describe, expect, it } from "vitest";
import {
  isImportSource,
  latestTrackingStage,
  nextTrackingStage,
  stagesForSource,
  statusForStage,
  trackingStageFormValues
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

describe("trackingStageFormValues", () => {
  it("precarga los datos guardados al corregir una etapa existente", () => {
    expect(trackingStageFormValues({
      occurred_at: "2026-12-10",
      reference: "BL-001",
      notes: "Llegó con rayón en la puerta",
      cost: { amount: 1250.5, currency: "USD", type: "Flete marítimo" }
    }, "2026-12-21")).toEqual({
      occurred_at: "2026-12-10",
      reference: "BL-001",
      notes: "Llegó con rayón en la puerta",
      cost_amount: "1250.5",
      cost_currency: "USD",
      cost_concept: "Flete marítimo"
    });
  });

  it("arranca en la fecha de hoy y vacío cuando la etapa es nueva", () => {
    expect(trackingStageFormValues(null, "2026-12-21")).toEqual({
      occurred_at: "2026-12-21",
      reference: "",
      notes: "",
      cost_amount: "",
      cost_currency: "DOP",
      cost_concept: ""
    });
  });

  it("una etapa guardada sin costo deja el costo vacío en DOP y recorta la fecha", () => {
    expect(trackingStageFormValues({
      occurred_at: "2026-12-10T00:00:00Z",
      reference: null,
      notes: null,
      cost: null
    }, "2026-12-21")).toEqual({
      occurred_at: "2026-12-10",
      reference: "",
      notes: "",
      cost_amount: "",
      cost_currency: "DOP",
      cost_concept: ""
    });
  });
});
