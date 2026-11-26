import { describe, expect, it } from "vitest";
import { toProfitabilityCsv, type ProfitabilityReportRow } from "@/lib/profitability-report";

function row(overrides: Partial<ProfitabilityReportRow> = {}): ProfitabilityReportRow {
  return {
    id: "p1",
    invoice_id: "i1",
    invoice_no: "INV-1",
    order_no: "OV-1",
    vin: "VIN123",
    make: "Toyota",
    model: "Corolla",
    seller: null,
    origin: "purchase",
    sale_kind: "own",
    sale_price: 1000000,
    sale_currency: "DOP",
    revenue_amount: 1000000,
    cost_amount: 800000,
    margin_amount: 200000,
    adjustment_amount: 10000,
    adjusted_margin: 190000,
    owner_amount: 0,
    commission_amount: 0,
    cost_status: "validated",
    policy_version: "c05-draft-v1",
    recognized_at: "2026-05-10",
    journal_entry_no: null,
    ...overrides
  };
}

describe("toProfitabilityCsv", () => {
  it("exporta el margen original y ajustado con encabezados visibles", () => {
    const csv = toProfitabilityCsv([row()]);
    expect(csv.split("\r\n")[0]).toContain("Margen ajustado DOP");
    expect(csv).toContain('"200000"');
    expect(csv).toContain('"190000"');
  });

  it("enlaza el número de asiento cuando existe", () => {
    const csv = toProfitabilityCsv([row({ journal_entry_no: 42 })]);
    expect(csv.split("\r\n")[0]).toContain("Asiento");
    expect(csv).toContain('"42"');
  });

  it("incluye vendedor y origen en el CSV", () => {
    const csv = toProfitabilityCsv([row({ seller: "Ana Ventas", origin: "purchase" })]);
    expect(csv.split("\r\n")[0]).toContain("Vendedor");
    expect(csv.split("\r\n")[0]).toContain("Origen");
    expect(csv).toContain('"Ana Ventas"');
    expect(csv).toContain('"purchase"');
  });

  it("escapa comillas y distingue consignación y costo pendiente", () => {
    const csv = toProfitabilityCsv([row({
      sale_kind: "consignment",
      cost_status: "pending",
      make: 'Toyota "Especial"',
      model: "",
      margin_amount: null,
      adjusted_margin: null
    })]);
    expect(csv).toContain('"Toyota ""Especial"""');
    expect(csv).toContain('"Consignación"');
    expect(csv).toContain('"Pendiente"');
  });

  it("separa venta, comisión y monto propietario en consignación (control C-14)", () => {
    const csv = toProfitabilityCsv([row({
      sale_kind: "consignment",
      origin: "consignment",
      sale_price: 1000000,
      revenue_amount: 50000,
      cost_amount: 0,
      margin_amount: 50000,
      adjustment_amount: 0,
      adjusted_margin: 50000,
      owner_amount: 950000,
      commission_amount: 50000
    })]);
    const [headerLine, dataLine] = csv.split("\r\n");
    expect(headerLine).toContain('"Monto propietario DOP","Comisión DOP"');
    expect(dataLine).toContain('"1000000"');
    expect(dataLine).toContain('"950000","50000"');
  });
});
