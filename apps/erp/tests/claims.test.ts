import { describe, expect, it } from "vitest";
import {
  CLAIM_CATEGORIES,
  CLAIM_CATEGORY_LABELS,
  CLAIM_STATUSES,
  CLAIM_STATUS_LABELS,
  CLAIM_STATUS_VARIANTS,
  claimCategoryLabel,
  claimStatusLabel,
  resolveClaimVehicle
} from "@/lib/claims";

describe("claims catalog", () => {
  it("labels every category and status", () => {
    expect(CLAIM_CATEGORIES.every((category) => Boolean(CLAIM_CATEGORY_LABELS[category.value]))).toBe(true);
    expect(CLAIM_STATUSES.every((status) => Boolean(CLAIM_STATUS_LABELS[status.value]))).toBe(true);
    expect(CLAIM_STATUSES.every((status) => Boolean(CLAIM_STATUS_VARIANTS[status.value]))).toBe(true);
  });

  it("formats known values and falls back to the raw value", () => {
    expect(claimCategoryLabel("warranty")).toBe("Garantía");
    expect(claimStatusLabel("in_review")).toBe("En revisión");
    expect(claimCategoryLabel("unknown")).toBe("unknown");
    expect(claimStatusLabel("unknown")).toBe("unknown");
  });
});

describe("claim vehicle resolution", () => {
  const base = {
    customerId: "customer-a",
    vehicleId: null,
    order: null,
    customerVehicleIds: ["vehicle-a"]
  };

  it("accepts a claim without order or vehicle", () => {
    expect(resolveClaimVehicle(base)).toEqual({ vehicleId: null });
  });

  it("accepts a vehicle that belongs to a customer sale", () => {
    expect(resolveClaimVehicle({ ...base, vehicleId: "vehicle-a" })).toEqual({ vehicleId: "vehicle-a" });
  });

  it("rejects a vehicle that is not sold to the customer", () => {
    expect(resolveClaimVehicle({ ...base, vehicleId: "vehicle-b" })).toEqual({
      error: "El vehículo no está asociado a una venta del cliente"
    });
  });

  it("rejects an order from another customer", () => {
    expect(
      resolveClaimVehicle({
        ...base,
        order: { customer_id: "customer-b", vehicle_id: "vehicle-b" }
      })
    ).toEqual({ error: "La orden seleccionada no pertenece al cliente" });
  });

  it("rejects a vehicle that does not match the selected order", () => {
    expect(
      resolveClaimVehicle({
        ...base,
        vehicleId: "vehicle-a",
        order: { customer_id: "customer-a", vehicle_id: "vehicle-b" }
      })
    ).toEqual({ error: "El vehículo no corresponde a la orden seleccionada" });
  });

  it("inherits the order vehicle when none is selected", () => {
    expect(
      resolveClaimVehicle({
        ...base,
        order: { customer_id: "customer-a", vehicle_id: "vehicle-a" }
      })
    ).toEqual({ vehicleId: "vehicle-a" });
  });

  it("uses the selected vehicle when the order has no vehicle", () => {
    expect(
      resolveClaimVehicle({
        ...base,
        vehicleId: "vehicle-a",
        order: { customer_id: "customer-a", vehicle_id: null }
      })
    ).toEqual({ vehicleId: "vehicle-a" });
  });
});
