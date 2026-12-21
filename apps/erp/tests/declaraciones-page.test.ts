import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, createSupabaseServerClientMock, declaracionesClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  declaracionesClientMock: vi.fn(() => null)
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/lib/user-permissions", async () => {
  const { PERMISSION_KEYS } = await import("@/lib/permission-catalog");
  return { getPermissions: async () => new Set<string>(PERMISSION_KEYS) };
});
vi.mock("./declaraciones-client", () => ({ DeclaracionesClient: declaracionesClientMock }));

import DeclaracionesPage from "@/app/(dashboard)/impuestos/declaraciones/page";

const fixtures = {
  invoices: [
    { id: "current-a", dealer_id: "dealer-a", status: "emitted", issue_date: "2024-05-10", itbis: 100, currency: "DOP", sale_orders: { exchange_rate: null } },
    { id: "current-b", dealer_id: "dealer-a", status: "emitted", issue_date: "2024-05-11", itbis: 50, currency: "DOP", sale_orders: { exchange_rate: null } },
    { id: "old-invoice", dealer_id: "dealer-a", status: "emitted", issue_date: "2024-04-30", itbis: 20, currency: "DOP", sale_orders: { exchange_rate: 60 } }
  ],
  transmissions: [
    { id: "reject-current", dealer_id: "dealer-a", invoice_id: "current-b", status: "rejected" },
    { id: "reject-old", dealer_id: "dealer-a", invoice_id: "old-invoice", status: "rejected" },
    { id: "reject-other-dealer", dealer_id: "dealer-b", invoice_id: "current-a", status: "rejected" }
  ],
  adjustments: [{
    id: "note-current", dealer_id: "dealer-a", ecf_type: "E34", itbis: 10, currency: "USD",
    original_invoice_id: "old-invoice", status: "accepted", sent_at: "2024-06-01T03:59:59.999Z"
  }, {
    id: "note-same-period", dealer_id: "dealer-a", ecf_type: "E33", itbis: 5, currency: "DOP",
    original_invoice_id: "current-a", status: "accepted_conditional", sent_at: "2024-05-15T16:00:00.000Z"
  }, {
    id: "note-next-period", dealer_id: "dealer-a", ecf_type: "E33", itbis: 5000, currency: "DOP",
    original_invoice_id: "old-invoice", status: "accepted", sent_at: "2024-06-01T04:00:00.000Z"
  }]
};

type Filter = { operator: "eq" | "in" | "gte" | "lt"; column: string; value: unknown };

function setup(options: {
  failTable?: string;
  invoices?: typeof fixtures.invoices;
  transmissions?: typeof fixtures.transmissions;
  adjustments?: typeof fixtures.adjustments;
} = {}) {
  const queries: Array<{ table: string; filters: Filter[] }> = [];
  const supabase = {
    from(table: string) {
      const query = { table, filters: [] as Filter[] };
      queries.push(query);
      const builder = {
        select: () => builder,
        eq: (column: string, value: unknown) => { query.filters.push({ operator: "eq", column, value }); return builder; },
        not: () => builder,
        in: (column: string, value: unknown[]) => { query.filters.push({ operator: "in", column, value }); return builder; },
        gte: (column: string, value: unknown) => { query.filters.push({ operator: "gte", column, value }); return builder; },
        lt: (column: string, value: unknown) => { query.filters.push({ operator: "lt", column, value }); return builder; },
        order: () => builder,
        range: async (from: number, to: number) => table === options.failTable
          ? { data: null, error: { message: "lectura incompleta" } }
          : { data: rowsFor(query).slice(from, to + 1), error: null },
        then: (resolve?: (value: { data: unknown[]; error: null }) => unknown, reject?: (reason: unknown) => unknown) =>
          Promise.resolve({ data: rowsFor(query), error: null }).then(resolve, reject),
        maybeSingle: async () => ({ data: null, error: null })
      };
      return builder;
    }
  };
  function rowsFor(query: typeof queries[number]): unknown[] {
    const sources: Record<string, unknown[]> = {
      invoices: options.invoices ?? fixtures.invoices,
      ecf_transmissions: options.transmissions ?? fixtures.transmissions,
      ecf_adjustments: options.adjustments ?? fixtures.adjustments,
      supplier_tax_documents: [],
      supplier_tax_document_payments: [],
      amortizations: [],
      foreign_service_payments: []
    };
    return (sources[query.table] ?? []).filter((row) => query.filters.every(({ operator, column, value }) => {
      const actual = (row as Record<string, unknown>)[column];
      if (operator === "eq") return actual === value;
      if (operator === "in") return (value as unknown[]).includes(actual);
      if (operator === "gte") return String(actual) >= String(value);
      return String(actual) < String(value);
    }));
  }

  requireActiveDealerMock.mockResolvedValue({ dealer: { id: "dealer-a" }, profile: { role: "finance" } });
  createSupabaseServerClientMock.mockResolvedValue(supabase);
  return queries;
}

describe("página de declaraciones IT-1", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("limita rechazos al dealer y facturas del período, manteniendo la tasa de la factura original de otra fecha", async () => {
    const queries = setup();
    const page = await DeclaracionesPage({ searchParams: Promise.resolve({ period: "202405" }) }) as {
      props: { children: Array<{ props: { summary: { itbisVentas: number; it1Error: string | null } } }> };
    };

    const rejectedQuery = queries.find(({ table }) => table === "ecf_transmissions")!;
    expect(rejectedQuery.filters).toContainEqual({ operator: "eq", column: "dealer_id", value: "dealer-a" });
    expect(rejectedQuery.filters).toContainEqual({ operator: "in", column: "invoice_id", value: ["current-a", "current-b"] });
    expect(queries.find(({ table }) => table === "ecf_adjustments")?.filters).toContainEqual({
      operator: "gte", column: "sent_at", value: "2024-05-01T04:00:00.000Z"
    });
    expect(queries.find(({ table }) => table === "ecf_adjustments")?.filters).toContainEqual({
      operator: "lt", column: "sent_at", value: "2024-06-01T04:00:00.000Z"
    });
    const originalRateQuery = queries.find(({ table, filters }) => table === "invoices" && filters.some((filter) => filter.operator === "in"));
    expect(originalRateQuery?.filters).toContainEqual({ operator: "eq", column: "dealer_id", value: "dealer-a" });
    expect(originalRateQuery?.filters).toContainEqual({ operator: "in", column: "id", value: ["old-invoice", "current-a"] });
    expect(page.props.children[1]?.props.summary).toMatchObject({ itbisVentas: -495, it1Error: null });
  });

  it("parte los rechazos por lotes de 200 facturas", async () => {
    const invoices = Array.from({ length: 201 }, (_, index) => ({
      id: `invoice-${String(index).padStart(3, "0")}`, dealer_id: "dealer-a", status: "emitted",
      issue_date: "2024-05-10", itbis: 1, currency: "DOP" as const, sale_orders: { exchange_rate: null }
    }));
    const queries = setup({ invoices, transmissions: [], adjustments: [] });

    await DeclaracionesPage({ searchParams: Promise.resolve({ period: "202405" }) });

    const rejectedQueries = queries.filter(({ table }) => table === "ecf_transmissions");
    expect(rejectedQueries.map(({ filters }) => filters.find((filter) => filter.column === "invoice_id")?.value))
      .toEqual([invoices.slice(0, 200).map(({ id }) => id), invoices.slice(200).map(({ id }) => id)]);
  });

  it("acepta las 20,000 facturas del límite IT-1 y falla con 20,001", async () => {
    const invoices = (count: number) => Array.from({ length: count }, (_, index) => ({
      id: `invoice-${index}`, dealer_id: "dealer-a", status: "emitted", issue_date: "2024-05-10",
      itbis: 1, currency: "DOP" as const, sale_orders: { exchange_rate: null }
    }));
    setup({ invoices: invoices(20_000), transmissions: [], adjustments: [] });

    const page = await DeclaracionesPage({ searchParams: Promise.resolve({ period: "202405" }) }) as {
      props: { children: Array<{ props: { summary: { itbisVentas: number } } }> };
    };
    expect(page.props.children[1]?.props.summary.itbisVentas).toBe(20_000);

    vi.clearAllMocks();
    setup({ invoices: invoices(20_001), transmissions: [], adjustments: [] });
    await expect(DeclaracionesPage({ searchParams: Promise.resolve({ period: "202405" }) }))
      .rejects.toThrow("supera el máximo de 20000 filas");
    expect(declaracionesClientMock).not.toHaveBeenCalled();
  });

  it("falla la página completa si una lectura paginada falla, sin exponer un resumen parcial", async () => {
    setup({ failTable: "ecf_transmissions" });

    await expect(DeclaracionesPage({ searchParams: Promise.resolve({ period: "202405" }) }))
      .rejects.toThrow("lectura incompleta");

    expect(declaracionesClientMock).not.toHaveBeenCalled();
  });
});
