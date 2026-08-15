import { describe, expect, it, vi } from "vitest";
import { syncVehicleBaseCosts, syncRepairOrderCost } from "@/lib/vehicle-costs-sync";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@autiva/database";

describe("syncVehicleBaseCosts", () => {
  it("inserts new costs for purchase price and DGII taxes when they don't exist yet", async () => {
    const insertedRows: any[] = [];
    const updatedRows: any[] = [];

    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "vehicle_costs") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockResolvedValue({
                    data: [], // no existing costs
                    error: null
                  })
                })
              })
            }),
            insert: vi.fn().mockImplementation((payload) => {
              insertedRows.push(payload);
              return Promise.resolve({ error: null });
            }),
            update: vi.fn().mockImplementation((payload) => {
              updatedRows.push(payload);
              return {
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockResolvedValue({ error: null })
                })
              };
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null })
              })
            })
          };
        }
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    const res = await syncVehicleBaseCosts(mockSupabase, "dealer-123", "veh-456", {
      purchasePrice: 15000,
      purchaseCurrency: "USD",
      placaAmount: 153000,
      marbeteAmount: 3000,
      co2Amount: 9000,
      date: "2026-05-14"
    });

    expect(res.success).toBe(true);
    expect(insertedRows.length).toBe(4);

    const purchase = insertedRows.find((r) => r.source_type === "vehicle_purchase");
    expect(purchase).toBeDefined();
    expect(purchase.amount).toBe(15000);
    expect(purchase.currency).toBe("USD");
    expect(purchase.date).toBe("2026-05-14");

    const placa = insertedRows.find((r) => r.source_type === "vehicle_tax_placa");
    expect(placa).toBeDefined();
    expect(placa.amount).toBe(153000);
    expect(placa.currency).toBe("DOP");

    const marbete = insertedRows.find((r) => r.source_type === "vehicle_tax_marbete");
    expect(marbete).toBeDefined();
    expect(marbete.amount).toBe(3000);

    const co2 = insertedRows.find((r) => r.source_type === "vehicle_tax_co2");
    expect(co2).toBeDefined();
    expect(co2.amount).toBe(9000);
  });

  it("updates existing costs and deletes costs whose amount was reduced to 0", async () => {
    const existing = [
      { id: "cost-1", source_type: "vehicle_purchase", amount: 12000, currency: "USD" },
      { id: "cost-2", source_type: "vehicle_tax_placa", amount: 100000, currency: "DOP" },
      { id: "cost-3", source_type: "vehicle_tax_co2", amount: 6000, currency: "DOP" }
    ];

    const updatedRows: any[] = [];
    const deletedIds: string[] = [];

    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "vehicle_costs") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockResolvedValue({
                    data: existing,
                    error: null
                  })
                })
              })
            }),
            insert: vi.fn().mockResolvedValue({ error: null }),
            update: vi.fn().mockImplementation((payload) => {
              updatedRows.push(payload);
              return {
                eq: vi.fn().mockImplementation((_col, _val) => ({
                  eq: vi.fn().mockResolvedValue({ error: null })
                }))
              };
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockImplementation((col, val) => {
                if (col === "id") deletedIds.push(val);
                return {
                  eq: vi.fn().mockResolvedValue({ error: null })
                };
              })
            })
          };
        }
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    // Updating vehicle: purchase increased to 14000, placa to 120000, CO2 became 0, marbete is 3000 (new)
    const res = await syncVehicleBaseCosts(mockSupabase, "dealer-123", "veh-456", {
      purchasePrice: 14000,
      purchaseCurrency: "USD",
      placaAmount: 120000,
      marbeteAmount: 3000,
      co2Amount: 0 // removed
    });

    expect(res.success).toBe(true);
    // CO2 should be deleted because amount is 0
    expect(deletedIds).toContain("cost-3");
    // Purchase and Placa should be updated
    expect(updatedRows.some((r) => r.amount === 14000)).toBe(true);
    expect(updatedRows.some((r) => r.amount === 120000)).toBe(true);
  });
});

describe("syncRepairOrderCost", () => {
  it("syncs repair order items into vehicle_costs with type Taller", async () => {
    let insertedCost: any = null;

    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "repair_orders") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  maybeSingle: vi.fn().mockResolvedValue({
                    data: {
                      id: "ro-1",
                      dealer_id: "dealer-123",
                      vehicle_id: "veh-456",
                      ro_no: "RO-00001",
                      status: "ready",
                      diagnosis: "Cambio de pastillas y aceite",
                      total: 7500,
                      currency: "DOP",
                      entered_at: "2026-05-15T10:00:00Z"
                    },
                    error: null
                  })
                })
              })
            })
          };
        }
        if (table === "repair_order_items") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({
                  data: [
                    { amount: 5000 },
                    { amount: 2500 }
                  ],
                  error: null
                })
              })
            })
          };
        }
        if (table === "vehicle_costs") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockReturnValue({
                    maybeSingle: vi.fn().mockResolvedValue({
                      data: null, // does not exist yet
                      error: null
                    })
                  })
                })
              })
            }),
            insert: vi.fn().mockImplementation((payload) => {
              insertedCost = payload;
              return Promise.resolve({ error: null });
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null })
              })
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  eq: vi.fn().mockResolvedValue({ error: null })
                })
              })
            })
          };
        }
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    const res = await syncRepairOrderCost(mockSupabase, "dealer-123", "ro-1");
    expect(res.success).toBe(true);
    expect(insertedCost).toBeDefined();
    expect(insertedCost.type).toBe("Taller");
    expect(insertedCost.amount).toBe(7500); // 5000 + 2500
    expect(insertedCost.source_type).toBe("repair_order");
    expect(insertedCost.source_id).toBe("ro-1");
    expect(insertedCost.note).toContain("Orden de taller #RO-00001: Cambio de pastillas y aceite");
  });
});
