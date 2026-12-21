import { describe, expect, it } from "vitest";
import { calcularRentabilidadVehiculo } from "@/lib/dgii-tax";
import {
  buildAccumulatedVehicleCosts,
  buildProjectedProfitabilityCosts,
  summarizeAccumulatedVehicleCosts,
  type LedgerVehicleCost,
  type VehicleCostComponentForView
} from "@/lib/vehicle-costs-view";

const labels = { purchase: "Compra", freight: "Flete", repair: "Reparación", other: "Otro" };

const component = (overrides: Partial<VehicleCostComponentForView> = {}): VehicleCostComponentForView => ({
  id: "component-1",
  concept: "freight",
  amount: 1500,
  currency: "DOP",
  base_amount: 1500,
  capitalization: "capitalize",
  validation_status: "pending",
  incurred_at: "2026-12-10",
  document_ref: "BL-1",
  notes: "Flete marítimo",
  ...overrides
});

describe("costos acumulados y beneficio con componentes de costo", () => {
  it("muestra los componentes registrados junto a los costos operativos y suma ambos", () => {
    const ledger: LedgerVehicleCost[] = [{
      id: "cost-1",
      type: "Taller",
      amount: 2000,
      currency: "DOP",
      date: "2026-12-09",
      note: "RO-1",
      source_type: "repair_order"
    }];

    const rows = buildAccumulatedVehicleCosts(ledger, [component()], labels);

    expect(rows.map((row) => [row.id, row.type, row.amount, row.origin])).toEqual([
      ["component:component-1", "Flete", 1500, "component"],
      ["cost:cost-1", "Taller", 2000, "ledger"]
    ]);
    expect(rows[0]).toMatchObject({
      date: "2026-12-10",
      note: "BL-1 · Flete marítimo",
      validation_status: "pending"
    });
    expect(summarizeAccumulatedVehicleCosts(rows)).toEqual({ DOP: 3500 });
  });

  it("no duplica la compra cuando ya existe un costo operativo de compra", () => {
    const ledger: LedgerVehicleCost[] = [{
      id: "cost-purchase",
      type: "Compra",
      amount: 900000,
      currency: "DOP",
      date: "2026-12-01",
      source_type: "vehicle_purchase"
    }];
    const purchase = component({ id: "component-purchase", concept: "purchase", amount: 900000, base_amount: 900000, validation_status: "validated", incurred_at: "2026-12-01" });

    const rows = buildAccumulatedVehicleCosts(ledger, [purchase], labels);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe("cost:cost-purchase");
    expect(summarizeAccumulatedVehicleCosts(rows)).toEqual({ DOP: 900000 });
  });

  it("muestra la compra del componente cuando no hay costo operativo de compra", () => {
    const purchase = component({ id: "component-purchase", concept: "purchase", amount: 900000, base_amount: 900000, validation_status: "validated", incurred_at: "2026-12-01" });

    const rows = buildAccumulatedVehicleCosts([], [purchase], labels);

    expect(rows.map((row) => [row.type, row.amount, row.validation_status])).toEqual([["Compra", 900000, "validated"]]);
    expect(summarizeAccumulatedVehicleCosts(rows)).toEqual({ DOP: 900000 });
  });

  it("deja fuera de totales y del beneficio los costos clasificados como excluidos", () => {
    const excluded = component({ id: "component-excluded", capitalization: "exclude", amount: 999, base_amount: 999 });

    const rows = buildAccumulatedVehicleCosts([], [excluded], labels);
    const profitabilityCosts = buildProjectedProfitabilityCosts([], [excluded], labels);

    expect(rows).toHaveLength(1);
    expect(rows[0]?.capitalization).toBe("exclude");
    expect(summarizeAccumulatedVehicleCosts(rows)).toEqual({});
    expect(profitabilityCosts).toEqual([]);
  });

  it("incluye pendientes y validados en el beneficio proyectado sin duplicar la compra", () => {
    const ledger: LedgerVehicleCost[] = [{
      id: "cost-1",
      type: "Taller",
      amount: 2000,
      currency: "DOP",
      date: "2026-12-09",
      source_type: "repair_order"
    }];
    const components: VehicleCostComponentForView[] = [
      component({ id: "component-pending", concept: "freight", amount: 1500, base_amount: 1500, validation_status: "pending" }),
      component({ id: "component-validated", concept: "repair", amount: 500, base_amount: 500, validation_status: "validated" }),
      component({ id: "component-expense", concept: "other", amount: 200, base_amount: 200, capitalization: "expense" }),
      component({ id: "component-purchase", concept: "purchase", amount: 900000, base_amount: 900000, validation_status: "validated" })
    ];

    const profitabilityCosts = buildProjectedProfitabilityCosts(ledger, components, labels);
    expect(profitabilityCosts.map((cost) => [cost.source_type, cost.amount, cost.currency])).toEqual([
      ["repair_order", 2000, "DOP"],
      ["vehicle_cost_component", 1500, "DOP"],
      ["vehicle_cost_component", 500, "DOP"],
      ["vehicle_cost_component", 200, "DOP"]
    ]);

    const rentabilidad = calcularRentabilidadVehiculo({
      precioLista: 1180000,
      monedaLista: "DOP",
      precioCompra: 15000,
      monedaCompra: "USD",
      source: "purchase",
      tasaCambio: 60,
      tasas: {
        placa: { amount: 0, currency: "DOP" },
        marbete: { amount: 0, currency: "DOP" },
        co2: { amount: 0, currency: "DOP" }
      },
      costosAdicionales: profitabilityCosts
    });

    expect(rentabilidad.otrosCostosDirectos).toBe(4200);
    expect(rentabilidad.gananciaNeta).toBe(95800);
  });
});
