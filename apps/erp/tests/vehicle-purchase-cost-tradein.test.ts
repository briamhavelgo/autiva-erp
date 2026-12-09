import { describe, expect, it } from "vitest";
import { rolesForEventType } from "../src/lib/accounting-posting";
import { EVENT_TYPE_LABELS } from "../src/lib/accounting-recovery";
import { SOURCE_TYPE_LABELS } from "../src/lib/journal-ledger";

describe("vehicle purchase, cost, and trade-in accounting metadata", () => {
  it("exposes posting roles for vehicle cost and trade-in events", () => {
    expect(rolesForEventType("vehicle_cost_capitalized")).toEqual([
      "inventory",
      "accounts_payable",
      "cash",
      "bank"
    ]);
    expect(rolesForEventType("vehicle_cost_expensed")).toEqual([
      "cost_of_sales",
      "accounts_payable",
      "cash",
      "bank"
    ]);
    expect(rolesForEventType("trade_in_received")).toEqual([
      "inventory",
      "accounts_receivable"
    ]);
  });

  it("includes human labels for new event and source types", () => {
    expect(EVENT_TYPE_LABELS.vehicle_cost_capitalized).toBeTruthy();
    expect(EVENT_TYPE_LABELS.vehicle_cost_expensed).toBeTruthy();
    expect(EVENT_TYPE_LABELS.trade_in_received).toBeTruthy();
    expect(SOURCE_TYPE_LABELS.vehicle_cost_component).toBeTruthy();
    expect(SOURCE_TYPE_LABELS.vehicle_cost_cogs_adjustment).toBeTruthy();
    expect(SOURCE_TYPE_LABELS.trade_in_received).toBeTruthy();
  });
});
