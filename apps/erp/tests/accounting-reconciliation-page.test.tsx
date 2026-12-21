import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mocks } = vi.hoisted(() => ({
  mocks: {
    rpc: vi.fn(),
    from: vi.fn(),
    createSupabaseServerClient: vi.fn(),
    requireActiveDealer: vi.fn(),
    baseCurrency: "DOP" as string | null,
    profileError: null as Error | null,
    legacyError: null as Error | null,
    historicalError: null as Error | null,
    historicalLines: [] as typeof historicalLines
  }
}));

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@autiva/ui/components", () => {
  const wrapper = (tag: string) => ({ children }: { children: ReactNode }) => createElement(tag, null, children);
  return {
    Badge: wrapper("span"),
    Button: wrapper("button"),
    Card: wrapper("section"),
    CardContent: wrapper("div"),
    CardHeader: wrapper("header"),
    CardTitle: wrapper("h2")
  };
});

import AccountingReconciliationPage from "@/app/(dashboard)/accounting/reconciliation/page";

const historicalLines = [
{
  journal_line_id: "line-1",
  entry_id: "entry-1",
  entry_date: "2026-03-31",
  description: "Compra",
  source_type: "purchase",
  source_id: "purchase-1",
  reversal_of: null,
  account_id: "inventory-1",
  account_code: "1300",
  account_name: "Inventario",
  vehicle_id: "vehicle-1",
  stock_no: "A-1",
  vin: "VIN-1",
  make: "Marca",
  model: "Modelo",
  base_debit: "100.00",
  base_credit: "0.00"
},
{
  journal_line_id: "line-no-vin-1",
  entry_id: "entry-no-vin-1",
  entry_date: "2026-03-30",
  description: "Importación sin VIN",
  source_type: "purchase",
  source_id: "purchase-no-vin-1",
  reversal_of: null,
  account_id: "inventory-1",
  account_code: "1300",
  account_name: "Inventario",
  vehicle_id: "vehicle-no-vin-1",
  stock_no: "B-1",
  vin: null,
  make: "Marca",
  model: "Modelo",
  base_debit: "25.15",
  base_credit: "0.00"
},
{
  journal_line_id: "line-no-vin-2",
  entry_id: "entry-no-vin-2",
  entry_date: "2026-03-29",
  description: "Importación sin VIN",
  source_type: "purchase",
  source_id: "purchase-no-vin-2",
  reversal_of: null,
  account_id: "inventory-1",
  account_code: "1300",
  account_name: "Inventario",
  vehicle_id: "vehicle-no-vin-2",
  stock_no: "B-2",
  vin: null,
  make: "Marca",
  model: "Modelo",
  base_debit: "10.20",
  base_credit: "0.00"
},
{
  journal_line_id: "line-unassigned",
  entry_id: "entry-unassigned",
  entry_date: "2026-03-28",
  description: "Saldo no atribuido",
  source_type: "adjustment",
  source_id: "adjustment-1",
  reversal_of: null,
  account_id: "inventory-1",
  account_code: "1300",
  account_name: "Inventario",
  vehicle_id: null,
  stock_no: null,
  vin: null,
  make: null,
  model: null,
  base_debit: "5.10",
  base_credit: "0.00"
}
];

function queryFor(table: string) {
  const query = {
    select: () => query,
    eq: () => query,
    in: () => query,
    lte: () => query,
    order: () => query,
    limit: () => query,
    maybeSingle: async () => ({
      data: table === "dealer_accounting_profiles" && mocks.baseCurrency
        ? { base_currency: mocks.baseCurrency }
        : null,
      error: table === "dealer_accounting_profiles" ? mocks.profileError : null
    }),
    then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
      const data = table === "accounting_periods"
        ? [{ id: "period-1", name: "2026", starts_on: "2026-01-01", ends_on: "2026-12-31", status: "open" }]
        : table === "accounting_posting_rules"
          ? [{ role: "inventory", account_id: "inventory-1" }]
          : table === "accounting_accounts"
            ? [{ id: "inventory-1", code: "1300", name: "Inventario" }]
            : [];
      return Promise.resolve({ data, error: null }).then(resolve, reject);
    }
  };
  return query;
}

function setupPage() {
  mocks.requireActiveDealer.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
  mocks.from.mockImplementation(queryFor);
  mocks.createSupabaseServerClient.mockResolvedValue({ from: mocks.from, rpc: mocks.rpc });
  mocks.rpc.mockImplementation(async (name: string) => {
    if (name === "get_vehicle_inventory_gl_reconciliation") {
      return {
        data: mocks.legacyError ? null : [{
          vehicle_id: "vehicle-1",
          stock_no: "A-1",
          vin: "VIN-1",
          make: "Marca",
          model: "Modelo",
          vehicle_status: "available",
          capitalized_cost_dop: "90.00",
          expected_inventory_dop: "95.00",
          gl_inventory_net_dop: "100.00",
          variance_dop: "5.00"
        }],
        error: mocks.legacyError
      };
    }
    return {
      data: mocks.historicalError
        ? null
        : { row_count: mocks.historicalLines.length, lines: mocks.historicalLines },
      error: mocks.historicalError
    };
  });
}

async function renderPage(cutDate?: string, periodId?: string) {
  return renderToStaticMarkup(await AccountingReconciliationPage({
    searchParams: Promise.resolve({
      ...(cutDate === undefined ? {} : { cut_date: cutDate }),
      ...(periodId ? { period_id: periodId } : {})
    })
  }));
}

describe("accounting reconciliation page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.baseCurrency = "DOP";
    mocks.profileError = null;
    mocks.legacyError = null;
    mocks.historicalError = null;
    mocks.historicalLines = historicalLines;
    setupPage();
  });

  it("shows operational and historical reports and loads the selected historical cut", async () => {
    const html = await renderPage("2026-03-31");

    expect(html).toContain("Costo capitalizado");
    expect(html).toContain("Inventario esperado");
    expect(html).toContain("Diferencia actual");
    expect(html).toContain("Saldo del mayor al corte");
    expect(html).toContain("RD$140.45");
    expect(html).toContain("vehicle-no-vin-1");
    expect(html).toContain("vehicle-no-vin-2");
    expect(html).toContain("Sin vehículo · RD$5.10");
    expect(html.match(/Vehículo sin VIN/g)).toHaveLength(2);
    expect(html).toContain("purchase-no-vin-1");
    expect(mocks.rpc).toHaveBeenCalledWith(
      "get_vehicle_inventory_gl_reconciliation_payload_as_of_date",
      { p_dealer_id: "dealer-1", p_cut_date: "2026-03-31" }
    );
  });

  it("defaults the historical date to the selected period end and the period form drops a stale cut", async () => {
    const html = await renderPage(undefined, "period-1");

    expect(mocks.rpc).toHaveBeenCalledWith(
      "get_vehicle_inventory_gl_reconciliation_payload_as_of_date",
      { p_dealer_id: "dealer-1", p_cut_date: "2026-12-31" }
    );
    // El formulario del período ya no arrastra el corte viejo: cambiar de período
    // sincroniza ambas secciones con el fin del período elegido (hallazgo #285 del QA).
    expect(html).not.toContain('name="cut_date" value="2026-12-31" type="hidden"');
    expect(html).not.toContain('<input type="hidden" name="cut_date"');
    expect(html).toContain('<input type="hidden" name="period_id" value="period-1"/>');
  });

  it("rejects an impossible cut date without querying or rendering a historical total", async () => {
    const html = await renderPage("2026-02-30");

    expect(html).toContain("Fecha de corte inválida");
    expect(html).toContain("Costo capitalizado actual");
    expect(html).not.toContain("Total de control");
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "get_vehicle_inventory_gl_reconciliation_payload_as_of_date",
      expect.anything()
    );
  });

  it("uses the dealer base currency for the historical total while keeping the operational report in DOP", async () => {
    mocks.baseCurrency = "USD";

    const html = await renderPage("2026-03-31");

    expect(html).toContain("Moneda base: USD");
    expect(html).toContain("US$140.45");
    expect(html).toContain("RD$90");
  });

  it("keeps the operational report visible when historical loading fails, without a partial total", async () => {
    mocks.historicalError = new Error("RPC histórica falló");

    const html = await renderPage("2026-03-31");

    expect(html).toContain("Costo capitalizado");
    expect(html).toContain("role=\"alert\"");
    expect(html).toContain("RPC histórica falló");
    expect(html).not.toContain("Total de control");
  });

  it("keeps the historical total visible when the operational report fails", async () => {
    mocks.legacyError = new Error("RPC operativa falló");

    const html = await renderPage("2026-03-31");

    expect(html).toContain("RPC operativa falló");
    expect(html).toContain("Saldo del mayor al corte");
    expect(html).toContain("RD$140.45");
  });

  it("hides the historical total when base currency cannot be loaded without changing the operational DOP report", async () => {
    mocks.profileError = new Error("Perfil financiero inaccesible");

    const html = await renderPage("2026-03-31");

    expect(html).toContain("Perfil financiero inaccesible");
    expect(html).toContain("Costo capitalizado actual");
    expect(html).toContain("RD$90");
    expect(html).not.toContain("Total de control");
    expect(html).not.toContain("100.00 DOP");
    expect(mocks.rpc).not.toHaveBeenCalledWith(
      "get_vehicle_inventory_gl_reconciliation_payload_as_of_date",
      expect.anything()
    );
  });
});
