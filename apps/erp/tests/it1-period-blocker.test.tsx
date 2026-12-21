import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  requireActiveDealerMock,
  createSupabaseServerClientMock,
  readPaginatedRowsMock,
  routerPushMock
} = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  readPaginatedRowsMock: vi.fn(),
  routerPushMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), useRouter: () => ({ push: routerPushMock }) }));
vi.mock("@/lib/user-permissions", async () => {
  const { PERMISSION_KEYS } = await import("@/lib/permission-catalog");
  return { getPermissions: async () => new Set<string>(PERMISSION_KEYS) };
});
vi.mock("@/lib/read-paginated-rows", () => ({ readPaginatedRows: readPaginatedRowsMock }));
vi.mock("@autiva/ui/components", async () => {
  const { createElement } = await import("react");
  return {
    Button: ({ children, variant: _variant, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: string }) => createElement("button", props, children),
    Input: (props: React.InputHTMLAttributes<HTMLInputElement>) => createElement("input", props),
    Label: (props: React.LabelHTMLAttributes<HTMLLabelElement>) => createElement("label", props)
  };
});
vi.mock("@/components/form-dialog", async () => {
  const { createElement, Fragment } = await import("react");
  return { FormDialog: ({ children, trigger }: { children: React.ReactNode; trigger: React.ReactNode }) => createElement(Fragment, null, trigger, children) };
});
vi.mock("@/lib/templates/excel-generator", () => ({ triggerDownload: vi.fn() }));
vi.mock("../src/app/(dashboard)/impuestos/declaraciones/actions", () => ({ saveIt1OpeningBalanceAction: vi.fn() }));

import { DeclaracionesClient, type DeclaracionesSummary } from "../src/app/(dashboard)/impuestos/declaraciones/declaraciones-client";
import DeclaracionesPage from "../src/app/(dashboard)/impuestos/declaraciones/page";

const supplierDocument = (ncf: string, document_kind = "invoice") => ({
  id: "document-1",
  ncf,
  document_kind,
  currency: "DOP" as const,
  exchange_rate: 1,
  itbis_facturado: 100,
  itbis_to_cost: 0,
  itbis_proportionality: 0,
  itbis_perceived: 0,
  isr_perceived: 0
});

function createSupabaseMock() {
  const query: Record<string, (...args: unknown[]) => unknown> = {};
  for (const method of ["select", "eq", "gte", "lt", "order"]) query[method] = () => query;
  query.maybeSingle = async () => ({ data: { itbis_credit_balance: 0 }, error: null });
  createSupabaseServerClientMock.mockResolvedValue({ from: () => query });
}

async function renderPeriod(period: string, document: ReturnType<typeof supplierDocument>) {
  requireActiveDealerMock.mockResolvedValue({ dealer: { id: "dealer-1" }, profile: { role: "owner" } });
  createSupabaseMock();
  readPaginatedRowsMock
    .mockResolvedValueOnce([]) // invoices
    .mockResolvedValueOnce([]) // sales adjustments
    .mockResolvedValueOnce([document]) // supplier documents for the selected month
    .mockResolvedValueOnce([{ id: "payment-1", payment_id: "payment-1", exchange_rate: 1, itbis_retained: 0, isr_retention_type: 2, isr_retained: 25, supplier_tax_documents: { currency: "DOP" } }])
    .mockResolvedValueOnce([]) // amortizations
    .mockResolvedValueOnce([]); // foreign retentions

  const page = await DeclaracionesPage({ searchParams: Promise.resolve({ period }) });
  const client = (page.props.children as React.ReactElement<{ summary: DeclaracionesSummary }>[]).find((child) => child.type === DeclaracionesClient);
  if (!client) throw new Error("DeclaracionesClient no encontrado");
  const summary = client.props.summary;
  return { summary, html: renderToStaticMarkup(createElement(DeclaracionesClient, { summary })) };
}

describe("bloqueo preventivo de IT-1 por notas históricas", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(["B0400000001", "E3400000001"])("bloquea IT-1 y CSV solo para el período con %s mal clasificada", async (ncf) => {
    const { summary, html } = await renderPeriod("202611", supplierDocument(ncf));

    expect(summary.period).toBe("202611");
    expect(summary.it1Error).toContain("activas clasificadas como factura");
    expect(summary.itbisComprasFacturado).toBeNull();
    expect(html).toContain("No se puede calcular el IT-1");
    expect(html).toContain("IT-1");
    expect(html).toContain("IR-17 · Retenciones a terceros");
    expect(html).toContain('disabled=""');
    expect(html).toContain("RD$25");
  });

  it("no bloquea una nota B04 ya clasificada como credit_note", async () => {
    const { summary, html } = await renderPeriod("202611", supplierDocument("B0400000001", "credit_note"));

    expect(summary.it1Error).toBeNull();
    expect(html).toContain("ITBIS facturado en compras");
    expect(html).not.toContain('disabled=""');
  });

  it("deja calcular y exportar en un período limpio", async () => {
    const { summary, html } = await renderPeriod("202612", supplierDocument("B0100000001"));

    expect(summary.period).toBe("202612");
    expect(summary.it1Error).toBeNull();
    expect(summary.itbisComprasFacturado).toBe(100);
    expect(html).not.toContain("No se puede calcular el IT-1");
    expect(html).toContain("ITBIS facturado en compras");
    expect(html).toContain("IR-17 · Retenciones a terceros");
    expect(html).not.toContain('disabled=""');
  });
});
