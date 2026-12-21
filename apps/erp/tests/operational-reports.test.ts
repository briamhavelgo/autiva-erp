import { describe, expect, it } from "vitest";
import {
  buildReportExportHref,
  buildReceivablesStatementRows,
  daysOverdue,
  eventTimestamp,
  fetchReceivablesStatementReport,
  groupReceivablesAging,
  mergeVehicleHistoryEvents,
  parseStatusFilter,
  splitInvoiceAmounts,
  summarizeReceivablesByClient,
  summarizeVehicleCosts,
  toConsignmentCsv,
  toCostOfSalesCsv,
  toOwnInventoryCsv,
  toReceivablesAgingCsv,
  toReceivablesByClientCsv,
  toReceivablesReceiptsCsv,
  toReceivablesCsv,
  toReceivablesStatementCsv,
  toSalesCsv,
  toVehicleHistoryCsv,
  OPERATIONAL_REPORT_HEADERS,
  type ConsignmentReportRow,
  type CostOfSalesReportRow,
  type OwnInventoryReportRow,
  type ReceivablesReportRow,
  type SalesReportRow,
  type VehicleHistoryEvent
} from "@/lib/operational-reports";

const salesRow: SalesReportRow = {
  id: "sale-1",
  issue_date: "2026-11-10",
  ncf: "B0100000001",
  invoice_no: "FAC-1",
  order_no: "OV-1",
  vin: "VIN-1",
  customer: "Cliente",
  origin: "Subasta",
  modality: "Contado",
  seller: "Vendedor",
  currency: "DOP",
  net_amount: 1000,
  charges_amount: 100,
  itbis_amount: 180,
  total_amount: 1280,
  status: "emitted"
};

const receivableRow: ReceivablesReportRow = {
  id: "receivable-1",
  customer: "Cliente",
  invoice_no: "FAC-1",
  debtor: "Cliente",
  start_date: "2026-11-01",
  due_date: "2026-11-15",
  currency: "DOP",
  total_amount: 1000,
  applied_amount: null,
  balance_amount: 1000,
  days_overdue: 0
};

const ownInventoryRow: OwnInventoryReportRow = {
  id: "vehicle-1",
  vin: "VIN-1",
  stock_no: "ST-1",
  make: "Toyota",
  model: "Corolla",
  source: "Importación directa",
  entered_at: "2026-10-01",
  location: "Patio",
  status: "available",
  currency: "USD",
  reference_purchase_price: 10000,
  validated_cost_amount: null,
  cost_status: "pending",
  branch: "Principal"
};

const consignmentRow: ConsignmentReportRow = {
  id: "consignment-1",
  vin: "VIN-1",
  owner: 'Dueño "A"',
  received_at: "2026-10-01",
  agreed_amount: 800000,
  currency: "DOP",
  price_amount: 1000000,
  price_currency: "DOP",
  commission_amount: null,
  status: "in",
  owner_balance_amount: null
};

const costOfSalesRow: CostOfSalesReportRow = {
  id: "profitability-1",
  vin: "VIN-1",
  invoice_no: "FAC-1",
  order_no: "OV-1",
  recognized_at: "2026-11-10T12:00:00.000Z",
  sale_kind: "consignment",
  cost_amount: null,
  cost_status: "pending",
  cost_policy_version: "v1",
  margin_amount: null
};

const historyEvent = (event: Partial<VehicleHistoryEvent> & Pick<VehicleHistoryEvent, "id" | "occurred_at" | "type">): VehicleHistoryEvent => ({
  reference: event.id,
  status: "active",
  actor: null,
  amount: null,
  currency: null,
  ...event
});

describe("reportes operativos CSV", () => {
  it("muestra las fechas sin hora en el mismo día calendario de la zona del dealer", () => {
    const rendered = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Santo_Domingo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(new Date(eventTimestamp("2026-12-10")));
    expect(rendered).toBe("2026-12-10");
  });

  it("mantiene los encabezados de los diez CSV iguales a los de sus tablas", () => {
    const csvByReport = {
      sales: toSalesCsv([]),
      receivables: toReceivablesCsv([]),
      "receivables-aging": toReceivablesAgingCsv([]),
      "receivables-statement": toReceivablesStatementCsv([]),
      "receivables-receipts": toReceivablesReceiptsCsv([]),
      "receivables-by-client": toReceivablesByClientCsv([]),
      inventory: toOwnInventoryCsv([]),
      consignments: toConsignmentCsv([]),
      "cost-of-sales": toCostOfSalesCsv([]),
      "vehicle-history": toVehicleHistoryCsv([])
    } as const;

    for (const [report, csv] of Object.entries(csvByReport) as Array<[keyof typeof csvByReport, string]>) {
      expect(csv.split("\r\n")[0]).toBe(OPERATIONAL_REPORT_HEADERS[report].map((header) => `"${header}"`).join(","));
    }
  });

  it("usa encabezados legibles para cada reporte", () => {
    expect(toSalesCsv([salesRow]).split("\r\n")[0]).toBe(
      '"Fecha","NCF","Factura","Orden","VIN","Cliente","Origen","Modalidad","Vendedor","Moneda","Neto","Cargos","ITBIS","Total","Estado"'
    );
    expect(toReceivablesCsv([receivableRow]).split("\r\n")[0]).toBe(
      '"Cliente","Factura","Deudor","Fecha","Vencimiento","Moneda","Total","Aplicado","Saldo","Días de mora"'
    );
    expect(toOwnInventoryCsv([ownInventoryRow]).split("\r\n")[0]).toBe(
      '"VIN","Stock","Marca","Modelo","Origen","Fecha de ingreso","Ubicación","Estado","Moneda","Compra (referencia)","Costo validado DOP","Validación","Sucursal"'
    );
    expect(toConsignmentCsv([consignmentRow]).split("\r\n")[0]).toBe(
      '"VIN","Propietario","Recepción","Valor pactado","Moneda pactada","Precio","Moneda precio","Comisión","Estado","Saldo propietario"'
    );
  });

  it("deja celdas vacías para importes nulos", () => {
    expect(toReceivablesCsv([receivableRow]).split("\r\n")[1]).toContain('"1000","","1000"');
    expect(toOwnInventoryCsv([ownInventoryRow]).split("\r\n")[1]).toContain('"USD","10000","","Pendiente"');
    expect(toConsignmentCsv([consignmentRow]).split("\r\n")[1]).toContain('"1000000","DOP","","En consignación",""');
  });

  it("escapa comillas en valores de texto", () => {
    expect(toConsignmentCsv([consignmentRow])).toContain('"Dueño ""A"""');
  });

  it("neutraliza fórmulas de hoja de cálculo en texto exportado", () => {
    expect(toConsignmentCsv([{ ...consignmentRow, owner: "=HYPERLINK(\"https://example.com\")" }])).toContain(
      "'=HYPERLINK(\"\"https://example.com\"\")"
    );
  });

  it("exporta costo de venta con costo pendiente y sin margen inventado", () => {
    const lines = toCostOfSalesCsv([costOfSalesRow]).split("\r\n");

    expect(lines[0]).toBe('"VIN","Factura","Orden","Fecha","Tipo","Costo DOP","Estado del costo","Versión de política","Margen DOP"');
    expect(lines[1]).toBe('"VIN-1","FAC-1","OV-1","2026-11-10T12:00:00.000Z","Consignación","Pendiente","Pendiente","v1",""');
  });

  it("exporta historial con columnas de evento y valores ausentes vacíos", () => {
    const event = historyEvent({
      id: "payment-1",
      occurred_at: "2026-11-10T12:00:00.000Z",
      type: "Pago",
      reference: 'Recibo "A"',
      description: "Pago de reserva",
      status: "active",
      actor: "Ana",
      amount: 100,
      currency: "DOP"
    });

    expect(toVehicleHistoryCsv([event]).split("\r\n")).toEqual([
      '"Fecha","Tipo de evento","Referencia","Descripción","Estado","Actor","Importe","Moneda"',
      '"2026-11-10T12:00:00.000Z","Pago","Recibo ""A""","Pago de reserva","active","Ana","100","DOP"'
    ]);
    expect(toVehicleHistoryCsv([historyEvent({ id: "order-1", occurred_at: "2026-11-10", type: "Orden" })]).split("\r\n")[1])
      .toBe('"2026-11-10","Orden","order-1","","active","","",""');
  });

  it("fusiona y ordena eventos por fecha con desempate determinista", () => {
    const events = mergeVehicleHistoryEvents([
      [historyEvent({ id: "payment-2", occurred_at: "2026-11-10T12:00:00.000Z", type: "Pago" })],
      [
        historyEvent({ id: "invoice-1", occurred_at: "2026-11-09T12:00:00.000Z", type: "Factura" }),
        historyEvent({ id: "order-1", occurred_at: "2026-11-10T12:00:00.000Z", type: "Orden" })
      ]
    ]);

    expect(events.map(({ id }) => id)).toEqual(["invoice-1", "order-1", "payment-2"]);
  });

  it("deduplica un evento repetido por su id sin colapsar referencias distintas", () => {
    const first = historyEvent({ id: "invoice:1", occurred_at: "2026-11-09", type: "Factura", reference: "FAC-1" });
    const duplicate = historyEvent({ id: "invoice:1", occurred_at: "2026-11-09", type: "Factura", reference: "FAC-1" });
    const otherInvoice = historyEvent({ id: "invoice:2", occurred_at: "2026-11-10", type: "Factura", reference: "FAC-1" });

    expect(mergeVehicleHistoryEvents([[first, otherInvoice], [duplicate]]).map(({ id }) => id)).toEqual(["invoice:1", "invoice:2"]);
  });

  it("no multiplica el importe de factura al fusionar pagos y asientos del mismo vehículo", () => {
    const invoice = historyEvent({ id: "invoice:1", occurred_at: "2026-11-09", type: "Factura", amount: 1000, currency: "DOP" });
    const events = mergeVehicleHistoryEvents([
      [invoice, historyEvent({ id: "payment:1", occurred_at: "2026-11-10", type: "Pago", amount: 100 })],
      [invoice, historyEvent({ id: "payment:2", occurred_at: "2026-11-11", type: "Pago", amount: 200 })],
      [invoice, historyEvent({ id: "journal:1", occurred_at: "2026-11-09", type: "Asiento", amount: 1000 })],
      [invoice, historyEvent({ id: "journal:2", occurred_at: "2026-11-10", type: "Asiento", amount: 100 })]
    ]);
    const invoiceEvents = events.filter((event) => event.type === "Factura");

    expect(invoiceEvents).toHaveLength(1);
    expect(invoiceEvents.reduce((sum, event) => sum + (event.amount ?? 0), 0)).toBe(1000);
    expect(events.filter((event) => event.type === "Pago" || event.type === "Asiento")).toHaveLength(4);
  });

  it("separa solo cargos adicionales del snapshot y deja el desglose histórico ausente en blanco", () => {
    expect(splitInvoiceAmounts(1280, [
      { amount: 100, mode: "additional" },
      { amount: 40, mode: "informational" },
      { amount: 20, mode: "included" }
    ])).toEqual({ netAmount: 1180, chargesAmount: 100 });
    expect(splitInvoiceAmounts(1280, [])).toEqual({ netAmount: null, chargesAmount: null });
  });

  it("suma solo costos capitalizados validados y mantiene pendiente cualquier costo abierto", () => {
    expect(summarizeVehicleCosts([
      { base_amount: 500, capitalization: "capitalize", validation_status: "validated" },
      { base_amount: 200, capitalization: "capitalize", validation_status: "pending" },
      { base_amount: 300, capitalization: "expense", validation_status: "validated" }
    ])).toEqual({ amount: 500, status: "pending" });
    expect(summarizeVehicleCosts([])).toEqual({ amount: null, status: "pending" });
  });

  it("calcula mora solo sobre saldos vencidos y excluye el día de vencimiento", () => {
    expect(daysOverdue("2026-11-09", 10, "2026-11-10")).toBe(1);
    expect(daysOverdue("2026-11-10", 10, "2026-11-10")).toBe(0);
    expect(daysOverdue("2026-11-09", 0, "2026-11-10")).toBe(0);
  });

  it("conserva los filtros activos en el enlace de exportación", () => {
    expect(buildReportExportHref("/api/reports/sales", {
      from: "2026-11-01",
      to: "2026-11-10",
      ncf: "B01 01",
      status: "emitted",
      customer: ""
    })).toBe("/api/reports/sales?from=2026-11-01&to=2026-11-10&ncf=B01+01&status=emitted");
  });

  it("conserva corte, cliente y moneda en el enlace CSV", () => {
    expect(buildReportExportHref("/api/reports/receivables-aging", {
      asOf: "2026-11-10",
      customerId: "c0000000-0000-4000-8000-000000000001",
      currency: "USD"
    })).toBe("/api/reports/receivables-aging?asOf=2026-11-10&customerId=c0000000-0000-4000-8000-000000000001&currency=USD");
  });

  it("agrupa el saldo de cada cuota por días vencidos al corte, sin calcular mora", () => {
    const am = (receivable_id: string, due_date: string, amount: number, paid_amount: number, status = "pending") => ({ receivable_id, due_date, amount, paid_amount, status });
    const rows = groupReceivablesAging([
      { id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-06-01", currency: "DOP", total: 1000, status: "active", sale_order_id: null },
      { id: "r2", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-10-20", currency: "DOP", total: 500, status: "active", sale_order_id: null },
      { id: "r3", customer_id: "c2", customer: "Berta", description: null, start_date: "2026-07-01", currency: "USD", total: 200, status: "active", sale_order_id: null }
    ], [
      am("r1", "2026-07-10", 250, 250, "paid"),
      am("r1", "2026-09-20", 250, 100),
      am("r1", "2026-10-20", 250, 0, "overdue"),
      am("r1", "2026-11-10", 150, 0),
      am("r1", "2026-12-10", 100, 0),
      am("r2", "2026-08-01", 500, 50),
      am("r3", "2026-07-15", 200, 0, "overdue")
    ], "2026-11-10");

    expect(rows).toEqual([
      expect.objectContaining({ customer: "Ana", currency: "DOP", age_current: 250, age_1_30: 250, age_31_60: 150, age_61_90: 0, age_over_90: 450, total_amount: 1500, applied_amount: 400, balance_amount: 1100 }),
      expect.objectContaining({ customer: "Berta", currency: "USD", age_current: 0, age_1_30: 0, age_31_60: 0, age_61_90: 0, age_over_90: 200, balance_amount: 200, applied_amount: 0 })
    ]);
  });

  it("no cuenta cuotas pagadas ni ajustadas y mide desde el inicio lo que no está cubierto por cuotas", () => {
    const rows = groupReceivablesAging([
      { id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-09-01", currency: "DOP", total: 300, status: "active", sale_order_id: null },
      { id: "r2", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", currency: "DOP", total: 100, status: "active", sale_order_id: null },
      { id: "r3", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-11", currency: "DOP", total: 999, status: "active", sale_order_id: null }
    ], [
      { receivable_id: "r1", due_date: "2026-10-01", amount: 100, paid_amount: 100, status: "paid" },
      { receivable_id: "r1", due_date: "2026-11-01", amount: 100, paid_amount: 0, status: "adjusted" },
      { receivable_id: "r1", due_date: "2026-12-01", amount: 100, paid_amount: 0, status: "pending" }
    ], "2026-11-10");

    expect(rows).toEqual([
      expect.objectContaining({ age_current: 100, age_1_30: 100, age_31_60: 0, age_61_90: 100, age_over_90: 0, balance_amount: 300 })
    ]);
  });

  it("resume por cliente y moneda sin mezclar monedas", () => {
    const rows = summarizeReceivablesByClient([
      { id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-10-01", currency: "DOP", total: 1000, status: "active", sale_order_id: null },
      { id: "r2", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-10-15", currency: "DOP", total: 500, status: "active", sale_order_id: null },
      { id: "r3", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-10-20", currency: "USD", total: 200, status: "paid", sale_order_id: null }
    ], [
      { receivable_id: "r1", paid_amount: 100 },
      { receivable_id: "r2", paid_amount: 50 }
    ]);

    expect(rows).toEqual([
      expect.objectContaining({ customer: "Ana", currency: "DOP", total_amount: 1500, applied_amount: 150, balance_amount: 1350, document_count: 2 }),
      expect.objectContaining({ customer: "Ana", currency: "USD", total_amount: 200, applied_amount: 0, balance_amount: 200, document_count: 1 })
    ]);
  });

  it("descuenta un recibo una sola vez si aparece por CxC y por orden", () => {
    const payment = {
      id: "p1", date: "2026-11-05", amount: 100, itbis_retained: 0, currency: "DOP",
      method: "transfer", note: null, record_status: "active", receivable_id: "r1", sale_order_id: "o1"
    };
    const rows = buildReceivablesStatementRows({
      receivables: [{ id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", total: 1000, currency: "DOP", status: "active", sale_order_id: "o1" }],
      amortizations: [{ id: "a1", receivable_id: "r1", due_date: "2026-12-01", amount: 1000, paid_amount: 100, status: "pending" }],
      payments: [payment, payment],
      invoices: [{ order_id: "o1", invoice_no: "FAC-1" }]
    });

    expect(rows.filter((row) => row.type === "payment")).toHaveLength(1);
    expect(rows.at(-1)?.balance_amount).toBe(900);
  });

  it("vincula anticipos de una orden a la CxC de la misma moneda sin afectar saldo", () => {
    const rows = buildReceivablesStatementRows({
      receivables: [
        { id: "r-dop", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", total: 1000, currency: "DOP", status: "active", sale_order_id: "o1" },
        { id: "r-usd", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", total: 500, currency: "USD", status: "active", sale_order_id: "o1" }
      ],
      amortizations: [],
      payments: [{
        id: "advance-usd", date: "2026-11-05", amount: 50, itbis_retained: 0, currency: "USD", method: "transfer",
        note: null, record_status: "active", receivable_id: null, sale_order_id: "o1"
      }],
      invoices: [{ order_id: "o1", invoice_no: "FAC-1" }]
    });

    expect(rows.find((row) => row.type === "advance")).toMatchObject({ receivable_id: "r-usd", balance_amount: 500 });
  });

  it("ignora el rango de fechas en el estado de cuenta, incluidos sus cobros", async () => {
    const paymentDateFilters: string[] = [];
    const rowsByTable: Record<string, Array<Record<string, unknown>>> = {
      receivables: [{
        id: "r1", customer_id: "c1", description: null, total: 1000, currency: "DOP", status: "active",
        start_date: "2026-11-01", sale_order_id: "o1", customers: { full_name: "Ana" }
      }],
      amortizations: [],
      payments: [],
      invoices: []
    };
    const supabase = {
      from(table: string) {
        const query: Record<string, (...args: unknown[]) => unknown> = {};
        const chain = () => query;
        query.select = chain;
        query.eq = chain;
        query.is = chain;
        query.in = chain;
        query.order = chain;
        query.gte = (column) => {
          if (table === "payments") paymentDateFilters.push(`gte:${String(column)}`);
          return query;
        };
        query.lte = (column) => {
          if (table === "payments") paymentDateFilters.push(`lte:${String(column)}`);
          return query;
        };
        query.range = async () => ({ data: rowsByTable[table] ?? [], error: null });
        return query;
      }
    } as unknown as Parameters<typeof fetchReceivablesStatementReport>[0];

    await fetchReceivablesStatementReport(supabase, "dealer-1", {
      customerId: "c1", from: "2026-11-05", to: "2026-11-10"
    });

    expect(paymentDateFilters).toEqual([]);
  });

  it("exporta los cuatro reportes de CxC a CSV", () => {
    const aging = groupReceivablesAging([
      { id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", currency: "DOP", total: 1000, status: "active", sale_order_id: null }
    ], [], "2026-11-10");
    const byClient = summarizeReceivablesByClient([
      { id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", currency: "DOP", total: 1000, status: "active", sale_order_id: null }
    ], []);
    const statement = buildReceivablesStatementRows({
      receivables: [{ id: "r1", customer_id: "c1", customer: "Ana", description: null, start_date: "2026-11-01", total: 1000, currency: "DOP", status: "active", sale_order_id: null }],
      amortizations: [], payments: [], invoices: []
    });

    expect(toReceivablesAgingCsv(aging).split("\r\n")[0]).toBe('"Cliente","Moneda","Por vencer","1-30 días","31-60 días","61-90 días","Más de 90 días","Total"');
    expect(toReceivablesStatementCsv(statement).split("\r\n")[0]).toBe('"Fecha","Tipo","Cliente","Factura","CxC","Vencimiento","Método","Moneda","Importe","Débito","Crédito","Saldo","Estado","Aplicación"');
    expect(toReceivablesReceiptsCsv([{
      id: "p1", date: "2026-11-05", customer: "Ana", invoice_no: "FAC-1", receivable_id: "r1", method: "transfer",
      currency: "DOP", amount: 100, itbis_retained: 0, status: "active", application: "Aplicado a CxC"
    }]).split("\r\n")[0]).toBe('"Fecha","Cliente","Factura","CxC","Método","Moneda","Importe","ITBIS retenido","Estado","Aplicación"');
    expect(toReceivablesByClientCsv(byClient).split("\r\n")[0]).toBe('"Cliente","Moneda","Total","Aplicado","Saldo","Documentos"');
  });

  it("acepta solo estados permitidos por el reporte", () => {
    const statuses = ["active", "paid", "cancelled"] as const;
    expect(parseStatusFilter("paid", statuses)).toBe("paid");
    expect(parseStatusFilter("pending", statuses)).toBeUndefined();
  });
});
