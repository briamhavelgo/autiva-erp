import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { requireActiveDealerMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock, canPerform: () => false }));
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
}

describe("FinancePage supplier credit-note balances", () => {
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

    const html = renderToStaticMarkup(await FinancePage());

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

  it("rejects a null credit-note page instead of treating it as empty", async () => {
    mockFinanceData({ notes: [], noteDataNull: true, balances: () => [] });

    await expect(FinancePage()).rejects.toThrow(/notas de crédito/i);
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

    await expect(FinancePage()).rejects.toThrow(/saldos.*inténtalo de nuevo/i);
  });
});
