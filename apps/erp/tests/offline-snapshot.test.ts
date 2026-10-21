import { describe, expect, it } from "vitest";
import { normalizeOfflineSnapshot } from "@/lib/offline-snapshot";

describe("normalizeOfflineSnapshot", () => {
  it("fills defaults for snapshots created by previous versions", () => {
    const snapshot = normalizeOfflineSnapshot({
      dealer_name: "QA Dealer",
      generated_at: "2026-10-21T12:00:00.000Z",
      summary: { available: 1 }
    });

    expect(snapshot).not.toBeNull();
    expect(snapshot?.version).toBe(1);
    expect(snapshot?.role).toBe("viewer");
    expect(snapshot?.plan).toBe("starter");
    expect(snapshot?.inventory_status).toEqual([]);
    expect(snapshot?.sections).toEqual([]);
    expect(snapshot?.summary.leads_active).toBe(0);
  });

  it("keeps the sections of a current snapshot", () => {
    const snapshot = normalizeOfflineSnapshot({
      version: 3,
      dealer_name: "QA Dealer",
      generated_at: "2026-10-21T12:00:00.000Z",
      sections: [
        {
          key: "inventory",
          label: "Inventario",
          columns: [{ key: "vehicle", label: "Vehículo" }],
          rows: [{ id: "1", cells: { vehicle: "Toyota Corolla" } }],
          total: 1
        }
      ]
    });

    expect(snapshot?.version).toBe(3);
    expect(snapshot?.sections).toHaveLength(1);
    expect(snapshot?.sections[0]?.rows[0]?.cells.vehicle).toBe("Toyota Corolla");
  });

  it("rejects stored values without generated_at", () => {
    expect(normalizeOfflineSnapshot(null)).toBeNull();
    expect(normalizeOfflineSnapshot({ dealer_name: "QA Dealer" })).toBeNull();
  });
});
