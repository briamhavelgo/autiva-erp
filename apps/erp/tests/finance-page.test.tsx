import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({
  requireActiveDealer: requireActiveDealerMock,
  canPerform: () => false
}));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/finance"
}));
vi.mock("@autiva/ui/components", async () => {
  const actual = await vi.importActual<typeof import("@autiva/ui/components")>("@autiva/ui/components");
  return {
    ...actual,
    Tabs: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    TabsList: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    TabsTrigger: ({ children }: { children: ReactNode }) => <button type="button">{children}</button>,
    TabsContent: ({ children }: { children: ReactNode }) => <div>{children}</div>
  };
});
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/lib/supplier-advance", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/supplier-advance")>();
  return {
    ...actual,
    advanceAvailable: () => 0,
    advanceStatus: () => "active",
    fetchAllPages: async <T,>(readPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) => {
      const { data, error } = await readPage(0, 999);
      if (error) throw new Error(error.message);
      return data ?? [];
    }
  };
});

import FinancePage from "@/app/(dashboard)/finance/page";

function mockFinanceData(options: {
  notes: Array<{ id: string; supplier_id: string; supplier_name: string; ncf: string }>;
  noteDataNull?: boolean;
  balances: (noteIds: string[]) => unknown[] | null;
}) {
  const rpc = vi.fn(async (name: string, args?: { p_note_ids: string[] }) => {
    if (name === "get_payable_settlement_totals") return { data: [], error: null };
    if (name === "get_supplier_credit_note_balances" && args) {
      return { data: options.balances(args.p_note_ids), error: null };
    }
    throw new Error(`Unexpected RPC call: ${name}`);
  });
  const from = (table: string) => {
    const filters: Array<[string, unknown]> = [];
    const query: Record<string, unknown> = {
      select: () => query,
      eq: (column: string, value: unknown) => { filters.push([column, value]); return query; },
      neq: () => query,
      not: () => query,
      in: () => query,
      order: () => query,
      limit: () => query,
      range: () => query,
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        const isCreditNotes = table === "supplier_tax_documents"
          && filters.some(([column, value]) => column === "document_kind" && value === "credit_note");
        return Promise.resolve({
          data: isCreditNotes && options.noteDataNull ? null : isCreditNotes ? options.notes.map((note) => ({
            ...note,
            dealer_id: "dealer-1",
            modified_ncf: null,
            issue_date: "2026-12-01",
            currency: "DOP",
            record_status: "active",
            amount_goods: 100,
            amount_services: 0,
            itbis_facturado: 0,
            isc: 0,
            other_taxes: 0,
            legal_tip: 0
          })) : [],
          error: null
        }).then(resolve, reject);
      }
    };
    return query;
  };
  createSupabaseServerClientMock.mockResolvedValue({ from, rpc });
  return rpc;
}

type ReceivableRecord = {
  id: string;
  dealer_id: string;
  total: number;
  status: string;
  next_due_date: string | null;
  created_at: string;
  sale_orders: { order_no: string; sale_currency: string } | null;
  customers: { full_name: string } | null;
};

type AmortizationRecord = {
  id: string;
  dealer_id: string;
  receivable_id: string;
  amount: number;
  paid_amount: number;
  status: string;
  due_date: string;
  created_at: string;
};

function createFinanceSupabaseMock(options: {
  receivables: ReceivableRecord[];
  amortizations: AmortizationRecord[];
  failAmortizationsAtOffset?: number;
  nullAmortizationsAtOffset?: number;
  failReceivablesAtOffset?: number;
}) {
  const recordedFilters: Array<{ table: string; op: string; column: string; value: unknown }> = [];

  function makeTableQuery(table: string) {
    const eqFilters: Array<[string, unknown]> = [];
    const inFilters: Array<[string, unknown[]]> = [];
    let rangeBounds: [number, number] | null = null;

    const execute = async (): Promise<{ data: unknown; error: { message: string } | null }> => {
      if (table === "receivables") {
        if (options.failReceivablesAtOffset !== undefined && rangeBounds && rangeBounds[0] >= options.failReceivablesAtOffset) {
          return { data: null, error: { message: "receivables late page error" } };
        }
        let rows = options.receivables;
        for (const [col, val] of eqFilters) {
          if (col === "dealer_id") rows = rows.filter((row) => row.dealer_id === val);
        }
        return {
          data: rangeBounds ? rows.slice(rangeBounds[0], rangeBounds[1] + 1) : rows,
          error: null
        };
      }

      if (table === "amortizations") {
        if (options.failAmortizationsAtOffset !== undefined && rangeBounds && rangeBounds[0] >= options.failAmortizationsAtOffset) {
          return { data: null, error: { message: "amortizations late page error" } };
        }
        if (options.nullAmortizationsAtOffset !== undefined && rangeBounds && rangeBounds[0] >= options.nullAmortizationsAtOffset) {
          return { data: null, error: null };
        }
        let rows = options.amortizations;
        for (const [col, val] of eqFilters) {
          if (col === "dealer_id") rows = rows.filter((row) => row.dealer_id === val);
        }
        for (const [col, vals] of inFilters) {
          if (col === "receivable_id") rows = rows.filter((row) => vals.includes(row.receivable_id));
        }
        return {
          data: rangeBounds ? rows.slice(rangeBounds[0], rangeBounds[1] + 1) : rows,
          error: null
        };
      }

      return { data: [], error: null };
    };

    const query: Record<string, unknown> = {
      select: () => query,
      eq: (column: string, value: unknown) => {
        recordedFilters.push({ table, op: "eq", column, value });
        eqFilters.push([column, value]);
        return query;
      },
      neq: () => query,
      not: () => query,
      in: (column: string, values: unknown[]) => {
        recordedFilters.push({ table, op: "in", column, value: values });
        inFilters.push([column, values]);
        return query;
      },
      order: () => query,
      limit: () => query,
      range: (from: number, to: number) => {
        rangeBounds = [from, to];
        return query;
      },
      then: (onFulfilled: (value: unknown) => unknown, onRejected?: (reason: unknown) => unknown) =>
        execute().then(onFulfilled, onRejected)
    };
    return query;
  }

  return {
    recordedFilters,
    client: {
      from: (table: string) => makeTableQuery(table),
      rpc: vi.fn().mockResolvedValue({ data: [], error: null })
    }
  };
}

describe("FinancePage regressions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveDealerMock.mockResolvedValue({
      user: { id: "actor-1" },
      profile: { role: "finance", dealer_id: "dealer-1" }
    });
  });

  it("paginates notes, batches balances and preserves note order without duplicates", async () => {
    const notes = Array.from({ length: 1001 }, (_, index) => ({
      id: `note-${index}`,
      dealer_id: "dealer-1",
      supplier_id: `supplier-${index}`,
      supplier_name: "Proveedor",
      ncf: `B04${String(index).padStart(10, "0")}`,
      modified_ncf: null,
      issue_date: "2026-12-01",
      currency: "DOP",
      record_status: "active",
      amount_goods: 100,
      amount_services: 0,
      itbis_facturado: 0,
      isc: 0,
      other_taxes: 0,
      legal_tip: 0
    }));
    const recorded: Array<{ table: string; op: string; values?: unknown[]; range?: [number, number] }> = [];
    const rpc = vi.fn(async (name: string, args?: { p_note_ids: string[]; p_supplier_id: string | null; p_details_only: boolean }) => {
      if (name === "get_payable_settlement_totals") return { data: [], error: null };
      if (name === "get_supplier_credit_note_balances" && args) {
        return {
          data: args.p_note_ids.map((note_id) => ({
            note_id, amount: 100, applied_amount: 0, available_amount: 100
          })).reverse().concat([{ note_id: args.p_note_ids[0]!, amount: 100, applied_amount: 0, available_amount: 100 }]),
          error: null
        };
      }
      throw new Error(`Unexpected RPC call: ${name}`);
    });

    const from = (table: string) => {
      const filters: Array<[string, unknown]> = [];
      let range: [number, number] | undefined;
      const query: Record<string, unknown> = {
        select: () => query,
        eq: (column: string, value: unknown) => { filters.push([column, value]); return query; },
        neq: () => query,
        not: () => query,
        in: (column: string, values: unknown[]) => { recorded.push({ table, op: column, values }); return query; },
        order: () => query,
        limit: () => query,
        range: (start: number, end: number) => { range = [start, end]; return query; },
        then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
          if (table === "supplier_tax_documents" && filters.some(([col, val]) => col === "document_kind" && val === "credit_note")) {
            recorded.push({ table, op: "range", range });
          }
          const rows = table === "supplier_tax_documents" && filters.some(([col, val]) => col === "document_kind" && val === "credit_note")
            ? notes
            : [];
          return Promise.resolve({ data: range ? rows.slice(range[0], range[1] + 1) : rows, error: null }).then(resolve, reject);
        }
      };
      return query;
    };
    createSupabaseServerClientMock.mockResolvedValue({ from, rpc });

    const html = renderToStaticMarkup(await FinancePage({}));

    expect(recorded.filter(({ table, op }) => table === "supplier_tax_documents" && op === "range").map(({ range }) => range))
      .toEqual([[0, 999], [1000, 1999]]);
    const balanceCalls = rpc.mock.calls.filter(([name, args]) => name === "get_supplier_credit_note_balances" && args);
    expect(balanceCalls).toHaveLength(3);
    expect(balanceCalls.every(([, args]) => args!.p_supplier_id === null && args!.p_details_only === true && args!.p_note_ids.length <= 500)).toBe(true);
    expect(html).toContain(notes[0]!.ncf);
    expect(html).toContain(notes[1]!.ncf);
    expect(balanceCalls.flatMap(([, args]) => args!.p_note_ids).sort()).toEqual(notes.map(({ id }) => id).sort());
    const payableFilters = recorded.filter(({ table }) => table === "payables");
    expect(payableFilters.every(({ values }) => (values?.length ?? 0) <= 40)).toBe(true);
    expect(payableFilters.flatMap(({ values }) => values ?? []).sort()).toEqual(notes.map(({ supplier_id }) => supplier_id).sort());
    expect(html.indexOf(notes[0]!.ncf)).toBeLessThan(html.indexOf(notes[1]!.ncf));
  });

  it("viewer omite notas activas y no llama al RPC privado de saldos", async () => {
    requireActiveDealerMock.mockResolvedValue({
      user: { id: "actor-1" },
      profile: { role: "viewer", dealer_id: "dealer-1" }
    });
    const rpc = mockFinanceData({
      notes: [{ id: "note-1", supplier_id: "supplier-1", supplier_name: "Proveedor", ncf: "B04000000001" }],
      balances: () => [{ note_id: "note-1", amount: 100, applied_amount: 0, available_amount: 100 }]
    });

    const html = renderToStaticMarkup(await FinancePage({}));

    expect(html).not.toContain("B04000000001");
    expect(rpc).not.toHaveBeenCalledWith("get_supplier_credit_note_balances", expect.anything());
  });

  it("rejects a null credit-note page instead of treating it as empty", async () => {
    mockFinanceData({ notes: [], noteDataNull: true, balances: () => [] });

    await expect(FinancePage({})).rejects.toThrow(/notas de crédito/i);
  });

  it("rejects a balance batch missing a requested note", async () => {
    mockFinanceData({
      notes: [
        { id: "note-1", supplier_id: "supplier-1", supplier_name: "Proveedor", ncf: "B04000000001" },
        { id: "note-2", supplier_id: "supplier-2", supplier_name: "Proveedor", ncf: "B04000000002" }
      ],
      balances: (noteIds) => [{
        note_id: noteIds[0],
        amount: 100,
        applied_amount: 0,
        available_amount: 100
      }]
    });

    await expect(FinancePage({})).rejects.toThrow(/saldos.*inténtalo de nuevo/i);
  });

  it("muestra el aviso de tope con 1,001 CxC, filtra por dealer_id y lee más de 20,000 cuotas sin cortar saldos", async () => {
    const receivables: ReceivableRecord[] = Array.from({ length: 1001 }, (_, index) => ({
      id: `rec-${index}`,
      dealer_id: "dealer-1",
      total: 100,
      status: index === 0 ? "defaulted" : "active",
      next_due_date: "2026-10-01",
      created_at: "2026-10-01T00:00:00Z",
      sale_orders: { order_no: `V-${index}`, sale_currency: "DOP" },
      customers: { full_name: `Cliente ${index}` }
    }));

    // 20,005 cuotas repartidas sobre las primeras CxC mostradas (>20,000 para verificar que no se trunca).
    const amortizations: AmortizationRecord[] = Array.from({ length: 20_005 }, (_, index) => ({
      id: `am-${index}`,
      dealer_id: "dealer-1",
      receivable_id: `rec-${index % 10}`,
      amount: 10,
      paid_amount: index >= 20_000 ? 5 : 0,
      status: index >= 20_000 ? "overdue" : "paid",
      due_date: "2026-10-01",
      created_at: "2026-10-01T00:00:00Z"
    }));

    const { client, recordedFilters } = createFinanceSupabaseMock({ receivables, amortizations });
    createSupabaseServerClientMock.mockResolvedValue(client);

    const html = renderToStaticMarkup(await FinancePage({}));

    expect(html).toContain("Se muestran los 1,000 cuentas por cobrar más recientes");
    expect(recordedFilters).toContainEqual({ table: "receivables", op: "eq", column: "dealer_id", value: "dealer-1" });
    expect(recordedFilters).toContainEqual({ table: "amortizations", op: "eq", column: "dealer_id", value: "dealer-1" });
    // rec-0 acumuló paid_amount=5 en índice 20,000 (después de las primeras 20,000 filas): RD$95 pendiente si leyó todas las cuotas.
    expect(html).toMatch(/RD\$\s*95(?!\d)/);
  });

  it("falla explícitamente si falla una página tardía de cuotas en vez de renderizar totales parciales", async () => {
    const receivables: ReceivableRecord[] = Array.from({ length: 12 }, (_, index) => ({
      id: `rec-${index}`,
      dealer_id: "dealer-1",
      total: 100,
      status: "active",
      next_due_date: "2026-10-01",
      created_at: "2026-10-01T00:00:00Z",
      sale_orders: { order_no: `V-${index}`, sale_currency: "DOP" },
      customers: { full_name: `Cliente ${index}` }
    }));
    const amortizations: AmortizationRecord[] = Array.from({ length: 1500 }, (_, index) => ({
      id: `am-${index}`,
      dealer_id: "dealer-1",
      receivable_id: `rec-${index % 12}`,
      amount: 10,
      paid_amount: 1,
      status: "pending",
      due_date: "2026-10-01",
      created_at: "2026-10-01T00:00:00Z"
    }));

    const { client } = createFinanceSupabaseMock({
      receivables,
      amortizations,
      failAmortizationsAtOffset: 1000
    });
    createSupabaseServerClientMock.mockResolvedValue(client);

    await expect(FinancePage({})).rejects.toThrow("amortizations late page error");
  });

  it("falla explícitamente si una página de cuentas por cobrar devuelve null sin error", async () => {
    const receivables: ReceivableRecord[] = Array.from({ length: 5 }, (_, index) => ({
      id: `rec-${index}`,
      dealer_id: "dealer-1",
      total: 100,
      status: "active",
      next_due_date: "2026-10-01",
      created_at: "2026-10-01T00:00:00Z",
      sale_orders: { order_no: `V-${index}`, sale_currency: "DOP" },
      customers: { full_name: `Cliente ${index}` }
    }));

    const { client } = createFinanceSupabaseMock({
      receivables,
      amortizations: [],
      nullAmortizationsAtOffset: 0
    });
    createSupabaseServerClientMock.mockResolvedValue(client);

    await expect(FinancePage({})).rejects.toThrow("No se pudo completar la lectura paginada");
  });
});
