import { describe, expect, it } from "vitest";
import { MAX_VEHICLE_PHOTOS, validateVehiclePhotoBatch } from "@/lib/vehicle-photos";

describe("validateVehiclePhotoBatch", () => {
  it("permite hasta 12 fotos por vehículo", () => {
    expect(MAX_VEHICLE_PHOTOS).toBe(12);
    expect(validateVehiclePhotoBatch(0, 12)).toBeNull();
    expect(validateVehiclePhotoBatch(10, 2)).toBeNull();
  });

  it("rechaza más de 12 fotos por vehículo", () => {
    expect(validateVehiclePhotoBatch(0, 13)).toBe("Excede el límite máximo de 12 fotos por vehículo.");
    expect(validateVehiclePhotoBatch(11, 2)).toBe("Excede el límite máximo de 12 fotos por vehículo.");
  });
});
