import { describe, expect, it } from "vitest";
import { fetchSalesReport, toSalesCsv, type SalesReportRow } from "@/lib/operational-reports";

type InvoiceRow = {
  id: string;
  dealer_id: string;
  ncf: string;
  invoice_no: string;
  order_id: string | null;
  customer_name: string;
  salesperson_name: string | null;
  subtotal: number;
  itbis: number;
  total: number;
  currency: string;
  issue_date: string;
  status: string;
  fee_breakdown: unknown;
  sale_orders: null;
};

function invoices(count: number, status = "issued"): InvoiceRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `inv-${String(index).padStart(5, "0")}`,
    dealer_id: "dealer-1",
    ncf: `B01${String(index).padStart(8, "0")}`,
    invoice_no: `F-${index}`,
    order_id: null,
    customer_name: `Cliente ${index}`,
    salesperson_name: "Vendedor QA",
    subtotal: 100,
    itbis: 18,
    total: 118,
    currency: "DOP",
    issue_date: "2026-11-11",
    status,
    fee_breakdown: null,
    sale_orders: null
  }));
}

function fakeSupabase(all: InvoiceRow[], pages: Array<[number, number]>) {
  return {
    from(table: string) {
      if (table !== "invoices") throw new Error(`tabla inesperada: ${table}`);
      let filtered = all;
      const builder = {
        select: () => builder,
        eq(column: string, value: unknown) {
          filtered = filtered.filter((row) => row[column as keyof InvoiceRow] === value);
          return builder;
        },
        gte: () => builder,
        lte: () => builder,
        ilike: () => builder,
        order: () => builder,
        range(from: number, to: number) {
          pages.push([from, to]);
          return Promise.resolve({ data: filtered.slice(from, to + 1), error: null });
        }
      };
      return builder;
    }
  };
}

describe("reportes con volumen controlado", () => {
  it("pagina todo el dataset y exporta exactamente las mismas filas", async () => {
    const all = invoices(2500);
    const pages: Array<[number, number]> = [];
    const rows = await fetchSalesReport(fakeSupabase(all, pages) as never, "dealer-1", {});

    expect(rows).toHaveLength(2500);
    expect(pages).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(new Set(rows.map((row) => row.id)).size).toBe(2500);

    const csvLines = toSalesCsv(rows).split("\r\n");
    expect(csvLines).toHaveLength(2501);
    expect(csvLines[1]).toContain("F-0");
    expect(csvLines.at(-1)).toContain("F-2499");
  });

  it("aplica el mismo filtro antes de paginar y en el CSV", async () => {
    const all = invoices(2500, "issued");
    all[42] = { ...all[42]!, status: "cancelled" };
    const pages: Array<[number, number]> = [];
    const rows = await fetchSalesReport(fakeSupabase(all, pages) as never, "dealer-1", { status: "issued" });

    expect(rows).toHaveLength(2499);
    expect(rows.some((row) => row.id === "inv-00042")).toBe(false);
    expect(pages).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
    expect(toSalesCsv(rows).split("\r\n")).toHaveLength(2500);
  });

  it("mantiene los importes sin multiplicarlos al paginar", async () => {
    const all = invoices(1200);
    const rows: SalesReportRow[] = await fetchSalesReport(fakeSupabase(all, []) as never, "dealer-1", {});

    const total = rows.reduce((sum, row) => sum + row.total_amount, 0);
    const itbis = rows.reduce((sum, row) => sum + row.itbis_amount, 0);
    expect(total).toBe(1200 * 118);
    expect(itbis).toBe(1200 * 18);
  });
});
