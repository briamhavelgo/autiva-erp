import { describe, expect, it } from "vitest";
import {
  buildVehiclePurchasePrefill,
  findPendingVehiclePurchases,
  type VehiclePurchaseOrderRow
} from "@/lib/vehicle-purchase-606";

const baseOrder: VehiclePurchaseOrderRow = {
  id: "po-1",
  po_no: "PO-00001",
  supplier_id: "sup-1",
  dealer_invoice_no: null,
  subtotal: 1000,
  itbis: 180,
  total: 1180,
  currency: "DOP",
  suppliers: { name: "Dealer Vecino", rnc: "130862346" },
  purchase_order_items: [
    {
      vehicles: {
        id: "v1",
        dealer_invoice_no: "B0100000001",
        acquired_at: "2026-10-01",
        make: "KIA",
        model: "SPORTAGE",
        year: 2020,
        vin: "VIN123"
      }
    }
  ]
};

describe("findPendingVehiclePurchases", () => {
  it("lists orders with supplier, invoice number and no covering 606 document", () => {
    const pending = findPendingVehiclePurchases([baseOrder], []);
    expect(pending).toHaveLength(1);
    expect(pending[0]).toMatchObject({ po_no: "PO-00001", vehicleLabel: "KIA SPORTAGE 2020", supplierName: "Dealer Vecino", total: 1180 });
  });

  it("clears an order linked directly by purchase_order_id", () => {
    const pending = findPendingVehiclePurchases([baseOrder], [{ purchase_order_id: "po-1", ncf: "B0100000001", supplier_id: "sup-1" }]);
    expect(pending).toHaveLength(0);
  });

  it("clears batch orders sharing one supplier invoice (same supplier + NCF, case-insensitive)", () => {
    const second: VehiclePurchaseOrderRow = {
      ...baseOrder,
      id: "po-2",
      po_no: "PO-00002",
      dealer_invoice_no: "b0100000001",
      purchase_order_items: [{ vehicles: { ...baseOrder.purchase_order_items![0]!.vehicles!, id: "v2", vin: "VIN456" } }]
    };
    const pending = findPendingVehiclePurchases(
      [baseOrder, second],
      [{ purchase_order_id: "po-1", ncf: "B0100000001", supplier_id: "sup-1" }]
    );
    expect(pending).toHaveLength(0);
  });

  it("ignores orders without vehicle, supplier or invoice number", () => {
    const noVehicle = { ...baseOrder, id: "po-3", purchase_order_items: [] };
    const noSupplier = { ...baseOrder, id: "po-4", supplier_id: null };
    const noInvoice = {
      ...baseOrder,
      id: "po-5",
      purchase_order_items: [{ vehicles: { ...baseOrder.purchase_order_items![0]!.vehicles!, dealer_invoice_no: null } }]
    };
    expect(findPendingVehiclePurchases([noVehicle, noSupplier, noInvoice], [])).toHaveLength(0);
  });
});

describe("buildVehiclePurchasePrefill", () => {
  it("prefills the 606 form from the vehicle purchase", () => {
    const prefill = buildVehiclePurchasePrefill(baseOrder);
    expect(prefill).toMatchObject({
      purchaseOrderId: "po-1",
      poNo: "PO-00001",
      supplierId: "sup-1",
      supplierName: "Dealer Vecino",
      supplierDocument: "130862346",
      ncf: "B0100000001",
      issueDate: "2026-10-01",
      expenseType: 9,
      amountGoods: 1000,
      itbis: 180,
      currency: "DOP"
    });
  });

  it("prefers the purchase order invoice number and returns null without one", () => {
    expect(buildVehiclePurchasePrefill({ ...baseOrder, dealer_invoice_no: "E320000000015" })?.ncf).toBe("E320000000015");
    const withoutInvoice = {
      ...baseOrder,
      purchase_order_items: [{ vehicles: { ...baseOrder.purchase_order_items![0]!.vehicles!, dealer_invoice_no: null } }]
    };
    expect(buildVehiclePurchasePrefill(withoutInvoice)).toBeNull();
  });
});
