import { describe, expect, it } from "vitest";
import { fetchJournalPage, fetchLedgerData } from "@/lib/journal-query";

type Row = Record<string, unknown>;

function fakeSupabase(tables: Record<string, Row[]>) {
  type Filter = (row: Row) => boolean;
  type Builder = {
    select: (...args: unknown[]) => Builder;
    eq: (column: string, value: unknown) => Builder;
    in: (column: string, values: unknown[]) => Builder;
    gte: (column: string, value: unknown) => Builder;
    lte: (column: string, value: unknown) => Builder;
    order: (...args: unknown[]) => Builder;
    range: (first: number, last: number) => Builder;
    then: (
      resolve: (value: { data: Row[]; count: number; error: null }) => unknown,
      reject?: (reason: unknown) => unknown
    ) => unknown;
  };

  const valueAt = (row: Row, path: string): unknown => path.split(".").reduce<unknown>((value, key) => {
    const object = Array.isArray(value) ? value[0] : value;
    return object && typeof object === "object" ? (object as Row)[key] : undefined;
  }, row);

  return {
    from(table: string) {
      const filters: Filter[] = [];
      let start = 0;
      let end = Number.MAX_SAFE_INTEGER;
      const builder: Builder = {
        select() { return builder; },
        eq(column, value) {
          filters.push((row) => valueAt(row, column) === value);
          return builder;
        },
        in(column, values) {
          filters.push((row) => values.includes(valueAt(row, column)));
          return builder;
        },
        gte(column, value) {
          filters.push((row) => String(valueAt(row, column)) >= String(value));
          return builder;
        },
        lte(column, value) {
          filters.push((row) => String(valueAt(row, column)) <= String(value));
          return builder;
        },
        order() { return builder; },
        range(first, last) {
          start = first;
          end = last;
          return builder;
        },
        then(resolve, reject) {
          const selected = (tables[table] ?? []).filter((row) => filters.every((filter) => filter(row)));
          return Promise.resolve({
            data: selected.slice(start, end + 1),
            count: selected.length,
            error: null
          }).then(resolve, reject);
        }
      };
      return builder;
    }
  };
}

describe("consultas del diario y mayor", () => {
  it("usa la fecha contable, incluye ambos límites y deja fuera del saldo inicial lo anterior y posterior al rango", async () => {
    const supabase = fakeSupabase({
      journal_lines: [
        { id: "line-before", entry_id: "entry-before", dealer_id: "dealer-a", account_id: "cash", base_debit: 50, base_credit: 0, journal_entries: { entry_date: "2026-11-09", description: "Antes", status: "posted", source_type: "manual", source_id: null } },
        { id: "line-from", entry_id: "entry-from", dealer_id: "dealer-a", account_id: "cash", base_debit: 10, base_credit: 0, journal_entries: [{ entry_date: "2026-11-10", description: "Desde", status: "posted", source_type: "invoice_revenue", source_id: "invoice-1" }] },
        { id: "line-to", entry_id: "entry-to", dealer_id: "dealer-a", account_id: "cash", base_debit: 0, base_credit: 5, journal_entries: { entry_date: "2026-11-20", description: "Hasta", status: "reversed", source_type: "manual", source_id: null } },
        { id: "line-after", entry_id: "entry-after", dealer_id: "dealer-a", account_id: "cash", base_debit: 100, base_credit: 0, journal_entries: { entry_date: "2026-11-21", description: "Después", status: "posted", source_type: "manual", source_id: null } }
      ]
    });

    const data = await fetchLedgerData(supabase as never, "dealer-a", "cash", {
      from: "2026-11-10",
      to: "2026-11-20"
    });

    expect(data.priorDebitCents).toBe(5000);
    expect(data.priorCreditCents).toBe(0);
    expect(data.lines.map(({ entryDate }) => entryDate)).toEqual(["2026-11-10", "2026-11-20"]);
    expect(data.lines.map(({ description }) => description)).toEqual(["Desde", "Hasta"]);
  });

  it("aplica filtros combinados y resuelve una factura invoice_revenue a su venta sin depender de compras o transferencias", async () => {
    const supabase = fakeSupabase({
      journal_entries: [
        { id: "entry-in-range", dealer_id: "dealer-a", entry_date: "2026-11-10", description: "Factura", status: "posted", source_type: "invoice_revenue", source_id: "invoice-1" },
        { id: "entry-before", dealer_id: "dealer-a", entry_date: "2026-11-09", description: "Anterior", status: "posted", source_type: "invoice_revenue", source_id: "invoice-2" },
        { id: "entry-other-source", dealer_id: "dealer-a", entry_date: "2026-11-15", description: "Otro origen", status: "posted", source_type: "invoice_cost", source_id: "invoice-3" },
        { id: "entry-other-dealer", dealer_id: "dealer-b", entry_date: "2026-11-15", description: "Otro dealer", status: "posted", source_type: "invoice_revenue", source_id: "invoice-4" }
      ],
      journal_lines: [
        { id: "line-1", dealer_id: "dealer-a", entry_id: "entry-in-range", account_id: "cash", base_debit: 100, base_credit: 0, currency: "DOP", memo: null }
      ],
      invoices: [
        { id: "invoice-1", dealer_id: "dealer-a", order_id: "sale-1", invoice_no: "B0100000001" }
      ],
      sale_orders: [
        { id: "sale-1", dealer_id: "dealer-a", order_no: "OV-00008", vehicle_id: null }
      ]
    });

    const result = await fetchJournalPage(supabase as never, "dealer-a", {
      from: "2026-11-10",
      to: "2026-11-20",
      sourceType: "invoice_revenue"
    }, 1);

    expect(result.total).toBe(1);
    expect(result.entries).toMatchObject([
      {
        id: "entry-in-range",
        sourceType: "invoice_revenue",
        sourceId: "invoice-1",
        lines: [{ accountId: "cash", debitCents: 10000 }]
      }
    ]);
    expect(result.sources.get("invoice_revenue:invoice-1")).toEqual({
      orderId: "sale-1",
      orderNo: "OV-00008",
      vehicleId: null,
      vehicleLabel: null,
      reference: "B0100000001"
    });
  });
});
