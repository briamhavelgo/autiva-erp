import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@autiva/database";
import {
  buildInventoryGlReconciliation,
  fetchInventoryGlLines,
  type InventoryGlLine
} from "@/lib/inventory-gl-reconciliation";

function line(index: number, overrides: Partial<InventoryGlLine> = {}): InventoryGlLine {
  const id = String(index).padStart(4, "0");
  return {
    journal_line_id: `line-${id}`,
    entry_id: `entry-${id}`,
    entry_date: "2026-03-31",
    description: `Línea ${index}`,
    source_type: "purchase",
    source_id: `source-${index}`,
    reversal_of: null,
    account_id: "inventory",
    account_code: "1300",
    account_name: "Inventario",
    vehicle_id: "vehicle-a",
    stock_no: "A",
    vin: "VIN-A",
    make: "Marca",
    model: "Modelo",
    base_debit: "0.00",
    base_credit: "0.00",
    ...overrides
  };
}

function clientForResponse(data: unknown, error: Error | null = null) {
  const rpc = vi.fn(async () => ({ data, error }));
  return {
    client: { rpc } as unknown as SupabaseClient<Database>,
    rpc
  };
}

describe("inventory GL reconciliation", () => {
  it("fetches all 1001 lines in one atomic, ordered RPC response", async () => {
    const rows = Array.from({ length: 1001 }, (_, index) =>
      line(index, { vehicle_id: index % 2 ? "vehicle-b" : "vehicle-a" })
    );
    const { client, rpc } = clientForResponse({ row_count: rows.length, lines: rows });

    const result = await fetchInventoryGlLines(client, "dealer-1", "2026-03-31");

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_vehicle_inventory_gl_reconciliation_payload_as_of_date", {
      p_dealer_id: "dealer-1",
      p_cut_date: "2026-03-31"
    });
    expect(result).toHaveLength(1001);
    expect(result.map(({ journal_line_id }) => journal_line_id)).toEqual(
      rows.map(({ journal_line_id }) => journal_line_id)
    );
  });

  it("rejects a null response instead of treating it as an empty successful result", async () => {
    const { client } = clientForResponse(null);

    await expect(fetchInventoryGlLines(client, "dealer-1", "2026-03-31")).rejects.toThrow(
      /respuesta.*inválida|incompleta/i
    );
  });

  it("propagates an RPC error without returning rows", async () => {
    const failure = new Error("RPC falló");
    const { client } = clientForResponse(null, failure);

    await expect(fetchInventoryGlLines(client, "dealer-1", "2026-03-31")).rejects.toBe(failure);
  });

  it("rejects a response whose declared row count does not match its data", async () => {
    const { client } = clientForResponse({ row_count: 1, lines: [] });

    await expect(fetchInventoryGlLines(client, "dealer-1", "2026-03-31")).rejects.toThrow(
      /respuesta.*inválida|incompleta/i
    );
  });

  it("rejects duplicate journal lines instead of silently counting them twice", async () => {
    const duplicate = line(1);
    const { client } = clientForResponse({ row_count: 2, lines: [duplicate, duplicate] });

    await expect(fetchInventoryGlLines(client, "dealer-1", "2026-03-31")).rejects.toThrow(
      /duplicada/i
    );
  });

  it("sums exact cents, keeps same-VIN vehicle IDs apart, and accounts for unassigned lines", () => {
    const result = buildInventoryGlReconciliation(
      [
        line(1, { base_debit: "100.10" }),
        line(2, { base_debit: "0.20" }),
        line(3, { base_credit: "0.05" }),
        line(4, { vehicle_id: "vehicle-b", vin: "VIN-A", base_debit: "1.00" }),
        line(5, { vehicle_id: null, base_debit: "2.00" })
      ],
      [{ id: "inventory", code: "1300", name: "Inventario" }, { id: "empty", code: "1301", name: "Vacía" }]
    );

    expect(result.totalCents).toBe("10325");
    expect(result.total).toBe("103.25");
    expect(result.accounts.map(({ accountId, balanceCents }) => [accountId, balanceCents])).toEqual([
      ["inventory", "10325"],
      ["empty", "0"]
    ]);
    expect(result.vehicles.map(({ vehicleId, balanceCents }) => [vehicleId, balanceCents])).toEqual([
      ["vehicle-a", "10025"],
      ["vehicle-b", "100"]
    ]);
    expect(result.unassigned.balanceCents).toBe("200");
    expect(JSON.stringify(result)).toContain('"balanceCents":"10325"');
  });

  it("orders vehicles by stock number (then VIN) instead of internal UUID", () => {
    const result = buildInventoryGlReconciliation(
      [
        // UUID lexicográficamente menor pero stock mayor: el orden viejo lo ponía primero.
        line(1, { vehicle_id: "11111111-0000-4000-8000-000000000010", stock_no: "A-0010", vin: "VIN-10", base_debit: "1.00" }),
        line(2, { vehicle_id: "99999999-0000-4000-8000-000000000002", stock_no: "A-0002", vin: "VIN-02", base_debit: "1.00" }),
        line(3, { vehicle_id: "aaaaaaaa-0000-4000-8000-000000000000", stock_no: null, vin: "VIN-00", base_debit: "1.00" }),
        line(4, { vehicle_id: "bbbbbbbb-0000-4000-8000-000000000001", stock_no: "A-0002", vin: "VIN-01", base_debit: "1.00" })
      ],
      [{ id: "inventory", code: "1300", name: "Inventario" }]
    );

    expect(result.vehicles.map(({ stockNo, vin }) => stockNo ?? vin)).toEqual(["A-0002", "A-0002", "A-0010", "VIN-00"]);
    expect(result.vehicles.slice(0, 2).map(({ vin }) => vin)).toEqual(["VIN-01", "VIN-02"]);
  });

  it("rejects amounts with unsupported fractional precision rather than rounding", () => {
    expect(() =>
      buildInventoryGlReconciliation([line(1, { base_debit: "0.001" })], [
        { id: "inventory", code: "1300", name: "Inventario" }
      ])
    ).toThrow(/importe inválido/i);
  });

  it("preserves the largest supported amount without floating-point loss", () => {
    const result = buildInventoryGlReconciliation(
      [line(1, { base_debit: "999999999999999999999999999999.99" })],
      [{ id: "inventory", code: "1300", name: "Inventario" }]
    );

    expect(result.totalCents).toBe("99999999999999999999999999999999");
    expect(result.total).toBe("999999999999999999999999999999.99");
  });
});
