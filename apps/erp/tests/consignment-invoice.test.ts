import { describe, expect, it } from "vitest";
import { buildConsignmentCommissionLine } from "@/lib/consignment-invoice";

describe("buildConsignmentCommissionLine", () => {
  it("computes 18% ITBIS-inclusive commission line from percentage rate", () => {
    const result = buildConsignmentCommissionLine({
      salePrice: 1_000_000,
      commissionRate: 10,
      commissionAmount: null,
      vehicleLabel: "Toyota Corolla 2022 · VIN 123"
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.gross).toBe(100_000);
    expect(result.line.qty).toBe(1);
    expect(result.line.itbis_rate).toBe(18);
    expect(result.line.is_exempt).toBe(false);
    expect(result.line.amount).toBe(84_745.76);
    expect(result.line.itbis).toBe(15_254.24);
    expect(Math.round((result.line.amount + result.line.itbis) * 100) / 100).toBe(100_000);
    expect(result.line.description).toContain("Comisión por venta en consignación");
    expect(result.line.description).toContain("Toyota Corolla 2022 · VIN 123");
  });

  it("uses fixed commissionAmount when provided", () => {
    const result = buildConsignmentCommissionLine({
      salePrice: 1_000_000,
      commissionRate: 10,
      commissionAmount: 59_000,
      vehicleLabel: "Honda Civic 2021 · VIN 456"
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.gross).toBe(59_000);
    expect(result.line.amount).toBe(50_000);
    expect(result.line.itbis).toBe(9_000);
  });

  it("rejects zero or negative commission", () => {
    const result = buildConsignmentCommissionLine({
      salePrice: 1_000_000,
      commissionRate: 0,
      commissionAmount: null,
      vehicleLabel: "Kia Rio 2020 · VIN 789"
    });

    expect(result.ok).toBe(false);
  });
});
