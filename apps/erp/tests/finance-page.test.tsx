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
    fetchAllPages: async () => []
  };
});

import FinancePage from "@/app/(dashboard)/finance/page";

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

describe("FinancePage CxC pagination and error handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveDealerMock.mockResolvedValue({
      user: { id: "actor-1" },
      profile: { role: "finance", dealer_id: "dealer-1" }
    });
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

    const html = renderToStaticMarkup(await FinancePage());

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

    await expect(FinancePage()).rejects.toThrow("amortizations late page error");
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

    await expect(FinancePage()).rejects.toThrow("No se pudo completar la lectura paginada");
  });
});
