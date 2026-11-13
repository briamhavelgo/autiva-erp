import { describe, expect, it } from "vitest";
import { SELLABLE_VEHICLE_STATUSES, isSellableVehicleStatus, saleVehicleLabel } from "@/lib/vehicle-sale-status";

describe("isSellableVehicleStatus", () => {
  it("acepta las unidades propias disponibles y las consignadas", () => {
    expect([...SELLABLE_VEHICLE_STATUSES]).toEqual(["available", "in_stock", "reserved", "consigned"]);
    for (const status of SELLABLE_VEHICLE_STATUSES) expect(isSellableVehicleStatus(status)).toBe(true);
  });

  it("rechaza unidades vendidas, devueltas, en tránsito o en taller", () => {
    for (const status of ["sold", "returned", "in_transit", "in_repair", "in_auction", "lost", "", null, undefined]) {
      expect(isSellableVehicleStatus(status)).toBe(false);
    }
  });
});

describe("saleVehicleLabel", () => {
  const vehicle = { stock_no: "CS-001", make: "Toyota", model: "Corolla", year: 2020 };

  it("marca las unidades en consignación", () => {
    expect(saleVehicleLabel({ ...vehicle, status: "consigned" })).toBe("CS-001 · Toyota Corolla 2020 · En consignación");
  });

  it("no marca las unidades propias", () => {
    expect(saleVehicleLabel({ ...vehicle, status: "available" })).toBe("CS-001 · Toyota Corolla 2020");
    expect(saleVehicleLabel({ ...vehicle, year: null, status: "in_stock" })).toBe("CS-001 · Toyota Corolla");
  });
});
