import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  toConsignmentCsv,
  toOwnInventoryCsv,
  toReceivablesCsv,
  toSalesCsv,
  toVehicleHistoryCsv,
  type ConsignmentReportRow,
  type OwnInventoryReportRow,
  type ReceivablesReportRow,
  type SalesReportRow,
  type VehicleHistoryEvent
} from "@/lib/operational-reports";
import { toProfitabilityCsv, type ProfitabilityReportRow } from "@/lib/profitability-report";

const outputDir = join(process.cwd(), "../../docs/evidencias/backlog-29-32/reportes-sinteticos");

function writeOnce(name: string, text: string) {
  mkdirSync(outputDir, { recursive: true });
  const path = join(outputDir, name);
  if (!existsSync(path)) writeFileSync(path, text, "utf8");
}

const sales: SalesReportRow[] = [
  {
    id: "sale-1", issue_date: "2026-11-11", ncf: "B0100000001", invoice_no: "F-1",
    order_no: "OV-1", vin: "VIN-SINT-001", customer: "Cliente QA", origin: "purchase",
    modality: "Contado", seller: "Vendedor QA", currency: "DOP", net_amount: 900000,
    charges_amount: 20000, itbis_amount: 0, total_amount: 920000, status: "emitted"
  },
  {
    id: "sale-2", issue_date: "2026-11-11", ncf: "B0100000002", invoice_no: "F-2",
    order_no: "OV-2", vin: "VIN-SINT-002", customer: "Cliente Local", origin: "purchase",
    modality: "Contado", seller: "Vendedor QA", currency: "DOP", net_amount: 900000,
    charges_amount: 0, itbis_amount: 0, total_amount: 900000, status: "emitted"
  }
];

const receivables: ReceivablesReportRow[] = [
  {
    id: "rec-1", customer: "Cliente QA", invoice_no: "F-1", debtor: "Cliente QA",
    start_date: "2026-11-11", due_date: "2026-12-11", currency: "DOP", total_amount: 920000,
    applied_amount: 200000, balance_amount: 720000, days_overdue: 0
  }
];

const ownInventory: OwnInventoryReportRow[] = [
  {
    id: "veh-1", vin: "VIN-SINT-001", stock_no: "STK-1", make: "Toyota", model: "Corolla",
    source: "purchase", entered_at: "2026-11-01", location: "Santo Domingo", status: "sold",
    currency: "DOP", reference_purchase_price: 800000, validated_cost_amount: 800000,
    cost_status: "validated", branch: "Principal"
  },
  {
    id: "veh-2", vin: "VIN-SINT-002", stock_no: "STK-2", make: "Honda", model: "Civic",
    source: "purchase", entered_at: "2026-11-02", location: "Santo Domingo", status: "available",
    currency: "DOP", reference_purchase_price: 700000, validated_cost_amount: null,
    cost_status: "pending", branch: "Principal"
  }
];

const consignment: ConsignmentReportRow[] = [
  {
    id: "cons-1", vin: "VIN-SINT-003", owner: "Propietario QA", received_at: "2026-11-03",
    agreed_amount: 1000000, currency: "DOP", price_amount: 1000000, price_currency: "DOP",
    commission_amount: 50000, status: "sold", owner_balance_amount: 950000
  }
];

const history: VehicleHistoryEvent[] = [
  { id: "h1", occurred_at: "2026-11-01", type: "Recepción", reference: "PO-1", status: "received", actor: "Operaciones QA", amount: 800000, currency: "DOP" },
  { id: "h2", occurred_at: "2026-11-11T10:00:00.000Z", type: "Factura", reference: "F-1", status: "emitted", actor: "Finanzas QA", amount: 920000, currency: "DOP" },
  { id: "h3", occurred_at: "2026-11-11T11:00:00.000Z", type: "Cobro", reference: "REC-1", status: "active", actor: "Caja QA", amount: 200000, currency: "DOP" }
];

const profitability: ProfitabilityReportRow[] = [
  {
    id: "p1", invoice_id: "inv-1", invoice_no: "F-1", order_no: "OV-1", vin: "VIN-SINT-001",
    make: "Toyota", model: "Corolla", seller: "Vendedor QA", origin: "purchase", sale_kind: "own",
    sale_price: 900000, sale_currency: "DOP", revenue_amount: 900000, cost_amount: 800000,
    margin_amount: 100000, adjustment_amount: -5000, adjusted_margin: 105000, owner_amount: 0,
    commission_amount: 0, cost_status: "validated", policy_version: "c05-draft-v1",
    recognized_at: "2026-11-11", journal_entry_no: 42
  }
];

describe("exportaciones sintéticas de reportes", () => {
  it("genera CSV de ventas y CxC que concilian con sus fuentes", () => {
    writeOnce("ventas.csv", toSalesCsv(sales));
    writeOnce("cxc.csv", toReceivablesCsv(receivables));
    const salesCsv = toSalesCsv(sales);
    const cxcCsv = toReceivablesCsv(receivables);
    expect(salesCsv.split("\r\n")).toHaveLength(3);
    expect(salesCsv).toContain('"920000"');
    expect(salesCsv).toContain('"900000"');
    expect(cxcCsv).toContain('"720000"');
  });

  it("separa inventario propio y consignado", () => {
    writeOnce("inventario-propio.csv", toOwnInventoryCsv(ownInventory));
    writeOnce("consignacion.csv", toConsignmentCsv(consignment));
    expect(toOwnInventoryCsv(ownInventory).split("\r\n")).toHaveLength(3);
    expect(toOwnInventoryCsv(ownInventory)).toContain('"Pendiente"');
    expect(toConsignmentCsv(consignment)).toContain('"950000"');
  });

  it("exporta historial con actor/moneda y rentabilidad con asiento", () => {
    writeOnce("historial-vin.csv", toVehicleHistoryCsv(history));
    writeOnce("rentabilidad.csv", toProfitabilityCsv(profitability));
    const historyCsv = toVehicleHistoryCsv(history);
    expect(historyCsv.split("\r\n")).toHaveLength(4);
    expect(historyCsv).toContain('"Finanzas QA"');
    expect(historyCsv).toContain('"DOP"');
    const profitCsv = toProfitabilityCsv(profitability);
    expect(profitCsv).toContain('"42"');
    expect(profitCsv).toContain('"105000"');
  });
});
