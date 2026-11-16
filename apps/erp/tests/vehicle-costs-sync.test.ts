import { describe, expect, it, vi } from "vitest";
import { syncVehicleBaseCosts, syncRepairOrderCost } from "@/lib/vehicle-costs-sync";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@autiva/database";

const { adminClient } = vi.hoisted(() => ({ adminClient: { from: vi.fn() } }));

vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => adminClient
}));

function bindAdminClient(client: SupabaseClient<Database>) {
  Object.assign(adminClient, { from: client.from });
}

function vehicleLookup() {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          maybeSingle: vi.fn().mockResolvedValue({ data: { id: "vehicle" }, error: null })
        })
      })
    })
  };
}

function baseCostSyncClient(insertError: { message: string } | null = null) {
  const insertedRows: any[] = [];
  const client = {
    from: vi.fn().mockImplementation((table: string) => {
      if (table === "vehicle_costs") {
        return {
          select: vi.fn().mockReturnValue({
            eq: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                in: vi.fn().mockResolvedValue({ data: [], error: null })
              })
            })
          }),
          insert: vi.fn().mockImplementation((payload) => {
            insertedRows.push(payload);
            return Promise.resolve({ error: insertError });
          })
        };
      }
      if (table === "vehicles") return vehicleLookup();
      return {};
    })
  } as unknown as SupabaseClient<Database>;
  return { client, insertedRows };
}

describe("syncVehicleBaseCosts", () => {
  it("deduce las tasas DGII del costo de compra cuando source es dealer_purchase", async () => {
    const insertedRows: any[] = [];

    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "vehicle_costs") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockResolvedValue({
                    data: [],
                    error: null
                  })
                })
              })
            }),
            insert: vi.fn().mockImplementation((payload) => {
              insertedRows.push(payload);
              return Promise.resolve({ error: null });
            }),
            update: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null })
              })
            }),
            delete: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockResolvedValue({ error: null })
              })
            })
          };
        }
        if (table === "vehicles") return vehicleLookup();
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    bindAdminClient(mockSupabase);
    const res = await syncVehicleBaseCosts("dealer-123", "veh-456", {
      purchasePrice: 20000,
      purchaseCurrency: "USD",
      placaAmount: 2000,
      placaCurrency: "USD",
      marbeteAmount: 50,
      co2Amount: 400,
      co2Currency: "USD",
      source: "dealer_purchase",
      date: "2026-05-14"
    });

    expect(res.success).toBe(true);
    expect(insertedRows.length).toBe(4);

    const purchase = insertedRows.find((r) => r.source_type === "vehicle_purchase");
    expect(purchase).toBeDefined();
    // 20,000 - (2000 + 50 + 400) = 17,550
    expect(purchase.amount).toBe(17550);
    expect(purchase.currency).toBe("USD");
    expect(purchase.note).toContain("Factura − Tasas");

    const placa = insertedRows.find((r) => r.source_type === "vehicle_tax_placa");
    expect(placa).toBeDefined();
    expect(placa.amount).toBe(2000);
    expect(placa.currency).toBe("USD");
    expect(placa.note).toContain("factura del dealer");

    const marbete = insertedRows.find((r) => r.source_type === "vehicle_tax_marbete");
    expect(marbete).toBeDefined();
    expect(marbete.amount).toBe(50);

    const co2 = insertedRows.find((r) => r.source_type === "vehicle_tax_co2");
    expect(co2).toBeDefined();
    expect(co2.amount).toBe(400);
  });

  it("mantiene el costo de compra completo sin deducciones en importaciones directas", async () => {
    const insertedRows: any[] = [];

    const mockSupabase = {
      from: vi.fn().mockImplementation((table: string) => {
        if (table === "vehicle_costs") {
          return {
            select: vi.fn().mockReturnValue({
              eq: vi.fn().mockReturnValue({
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockResolvedValue({ data: [], error: null })
                })
              })
            }),
            insert: vi.fn().mockImplementation((payload) => {
              insertedRows.push(payload);
              return Promise.resolve({ error: null });
            })
          };
        }
        if (table === "vehicles") return vehicleLookup();
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    bindAdminClient(mockSupabase);
    const res = await syncVehicleBaseCosts("dealer-123", "veh-789", {
      purchasePrice: 15000,
      purchaseCurrency: "USD",
      placaAmount: 153000,
      placaCurrency: "DOP",
      marbeteAmount: 3000,
      co2Amount: 9000,
      co2Currency: "DOP",
      source: "purchase",
      date: "2026-05-14"
    });

    expect(res.success).toBe(true);
    const purchase = insertedRows.find((r) => r.source_type === "vehicle_purchase");
    expect(purchase.amount).toBe(15000);
    expect(purchase.note).toBe("Costo de adquisición del vehículo");
  });

  it("convierte los costos incluidos a la moneda de compra antes de deducirlos", async () => {
    const { client, insertedRows } = baseCostSyncClient();
    bindAdminClient(client);

    const result = await syncVehicleBaseCosts("dealer-123", "veh-456", {
      purchasePrice: 20000,
      purchaseCurrency: "USD",
      exchangeRate: 60,
      placaAmount: 120000,
      placaCurrency: "DOP",
      marbeteAmount: 3000,
      marbeteCurrency: "DOP",
      co2Amount: 6000,
      co2Currency: "DOP",
      source: "dealer_purchase"
    });

    expect(result.success).toBe(true);
    const purchase = insertedRows.find((row) => row.source_type === "vehicle_purchase");
    expect(purchase).toBeDefined();
    expect(purchase.amount).toBe(17850);
    expect(insertedRows.find((row) => row.source_type === "vehicle_tax_placa")).toMatchObject({ amount: 120000, currency: "DOP" });
    expect(insertedRows.find((row) => row.source_type === "vehicle_tax_marbete")).toMatchObject({ amount: 3000, currency: "DOP" });
  });

  it("falla antes de escribir si falta la tasa para deducir costos en otra moneda", async () => {
    const { client, insertedRows } = baseCostSyncClient();
    bindAdminClient(client);

    const result = await syncVehicleBaseCosts("dealer-123", "veh-456", {
      purchasePrice: 20000,
      purchaseCurrency: "USD",
      placaAmount: 120000,
      placaCurrency: "DOP",
      marbeteAmount: 3000,
      marbeteCurrency: "DOP",
      co2Amount: 6000,
      co2Currency: "DOP",
      source: "dealer_purchase"
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/tasa de cambio/i);
    expect(insertedRows).toHaveLength(0);
  });

  it("devuelve los errores de persistencia en lugar de confirmar la sincronización", async () => {
    const { client } = baseCostSyncClient({ message: "database unavailable" });
    bindAdminClient(client);

    const result = await syncVehicleBaseCosts("dealer-123", "veh-456", {
      purchasePrice: 20000,
      purchaseCurrency: "USD",
      source: "import"
    });

    expect(result).toEqual({ success: false, error: "database unavailable" });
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
        if (table === "vehicles") return vehicleLookup();
        return {};
      })
    } as unknown as SupabaseClient<Database>;

    bindAdminClient(mockSupabase);
    const res = await syncVehicleBaseCosts("dealer-123", "veh-456", {
      purchasePrice: 14000,
      purchaseCurrency: "USD",
      placaAmount: 120000,
      marbeteAmount: 3000,
      co2Amount: 0
    });

    expect(res.success).toBe(true);
    expect(deletedIds).toContain("cost-3");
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
                eq: vi.fn().mockReturnValue({
                  in: vi.fn().mockReturnValue({
                    data: [
                      { amount: 5000 },
                      { amount: 2500 }
                    ],
                    error: null
                  })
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
                      data: null,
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

    bindAdminClient(mockSupabase);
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
