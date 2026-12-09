import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

const { dealerMock, serverMock, rpcMock, panelMock } = vi.hoisted(() => ({
  dealerMock: vi.fn(),
  serverMock: vi.fn(),
  rpcMock: vi.fn(),
  panelMock: vi.fn(() => null)
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: dealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: serverMock }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@/components/accounting/journal-entry-panel", () => ({ JournalEntryPanel: panelMock }));
vi.mock("@autiva/ui/components", () => ({
  Badge: "span",
  Button: "button",
  Card: "section",
  CardContent: "div",
  CardHeader: "header",
  CardTitle: "h2",
  Table: "table",
  TableBody: "tbody",
  TableCell: "td",
  TableFooter: "tfoot",
  TableHead: "th",
  TableHeader: "thead",
  TableRow: "tr"
}));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/status-badge", () => ({ StatusBadge: () => null }));
vi.mock("@/lib/format", () => ({
  fmtDate: () => "",
  fmtMoney: (amount: number) => String(amount),
  fmtMoneyDecimal: () => ""
}));

import ExpenseInvoiceDetailPage from "@/app/(dashboard)/finance/expenses/[id]/page";

function text(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(text).join(" ");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!isValidElement<{ children?: ReactNode }>(node)) return "";
  if (typeof node.type === "function") return text(node.type(node.props));
  return text(node.props.children);
}

function hrefs(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(hrefs);
  if (!isValidElement<{ children?: ReactNode; href?: string }>(node)) return [];
  return [
    ...(typeof node.props.href === "string" ? [node.props.href] : []),
    ...hrefs(node.props.children)
  ];
}

function panelProps(node: ReactNode): unknown[] {
  if (Array.isArray(node)) return node.flatMap(panelProps);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [
    ...(node.type === panelMock ? [node.props] : []),
    ...panelProps(node.props.children)
  ];
}

function configureDb({
  recordStatus = "active",
  paymentCount = 1,
  paymentError = null
}: { recordStatus?: string; paymentCount?: number; paymentError?: { message: string } | null } = {}) {
  const document = {
    id: "credit-note-1",
    supplier_id: "supplier-1",
    ncf: "B0400000001",
    supplier_name: "Proveedor",
    issue_date: "2026-01-01",
    expense_type: 2,
    currency: "DOP",
    expense_account_id: null,
    record_status: recordStatus,
    void_reason: "Error de captura",
    document_kind: "credit_note",
    amount_goods: 100,
    amount_services: 0,
    itbis_facturado: 0,
    isc: 0,
    other_taxes: 0,
    legal_tip: 0,
    payables: []
  };
  const payments = {
    select: () => payments,
    eq: () => payments,
    order: () => payments,
    limit: () => payments,
    then: (resolve: (value: unknown) => unknown) => Promise.resolve({
      data: [{ id: "payment-1", date: "2026-01-02", amount: 20, currency: "DOP", record_status: "active", payables: { description: "Factura" } }],
      count: paymentCount,
      error: paymentError
    }).then(resolve)
  };
  const query = (table: string) => {
    const value: unknown = table === "supplier_tax_documents" ? document : [];
    const builder = {
      select: () => builder,
      eq: () => builder,
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => ({ data: value, error: null }),
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: value, error: null }).then(resolve)
    };
    if (table === "payments") return payments;
    return builder;
  };
  serverMock.mockResolvedValue({ from: query, rpc: rpcMock });
}

describe("detalle de nota de crédito de proveedor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dealerMock.mockResolvedValue({ profile: { dealer_id: "dealer-1" } });
    rpcMock.mockImplementation((name: string, args: Record<string, unknown>) => {
      if (name === "get_payable_settlement_totals") return Promise.resolve({ data: [], error: null });
      if (name === "get_supplier_credit_note_balances"
        && args.p_dealer_id === "dealer-1"
        && args.p_supplier_id === "supplier-1"
        && JSON.stringify(args.p_note_ids) === JSON.stringify(["credit-note-1"])
        && args.p_details_only === true) {
        return Promise.resolve({
          data: [{ note_id: "credit-note-1", amount: 100, applied_amount: 75, available_amount: 25 }],
          error: null
        });
      }
      return Promise.resolve({ data: null, error: { message: `Unknown RPC: ${name}` } });
    });
  });

  it("usa el saldo consolidado y avisa si el historial se trunca", async () => {
    configureDb({ paymentCount: 1001 });

    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: "credit-note-1" }) });

    expect(rpcMock).toHaveBeenCalledWith("get_supplier_credit_note_balances", {
      p_dealer_id: "dealer-1",
      p_supplier_id: "supplier-1",
      p_note_ids: ["credit-note-1"],
      p_details_only: true
    });
    expect(text(result)).toContain("75");
    expect(text(result)).toContain("25");
    expect(text(result)).toContain("historial de aplicaciones está truncado");
  });

  it("no expone error crudo ni presenta saldo cuando falla la RPC", async () => {
    configureDb();
    rpcMock.mockImplementation((name: string) => name === "get_payable_settlement_totals"
      ? Promise.resolve({ data: [], error: null })
      : Promise.resolve({ data: null, error: { message: "detalle sensible de PostgREST" } }));

    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: "credit-note-1" }) });
    const rendered = text(result);

    expect(rendered).toContain("Saldo no disponible");
    expect(rendered).toContain("No se pudo cargar el saldo consolidado");
    expect(rendered).not.toContain("detalle sensible de PostgREST");
  });

  it("muestra el comprobante B01 sin CxP con guiones, sin enlace de deuda y conserva el panel", async () => {
    const document = {
      id: "document-b01",
      ncf: "B0100000001",
      supplier_name: "Proveedor",
      issue_date: "2026-12-01",
      expense_type: 2,
      currency: "DOP",
      record_status: "active",
      document_kind: "invoice",
      amount_goods: 250,
      amount_services: 0,
      itbis_facturado: 25,
      isc: 0,
      other_taxes: 0,
      legal_tip: 0,
      payables: []
    };
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: document, error: null })
    };
    serverMock.mockResolvedValue({ from: () => query, rpc: rpcMock });

    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: document.id }) });
    const rendered = text(result);

    expect(rendered).toContain("Comprobante fiscal");
    expect(rendered).toContain("275");
    expect(rendered).toContain("Aplicado -");
    expect(rendered).toContain("Pendiente -");
    expect(hrefs(result)).toContain("/impuestos/606");
    expect(hrefs(result)).not.toContain("/finance");
    expect(panelProps(result)).toContainEqual({
      sources: [{ sourceType: "supplier_tax_document", sourceId: document.id }],
      journalHref: "/accounting/journal"
    });
  });

  it("muestra una nota de débito sin CxP como comprobante fiscal y sin enlace de deuda", async () => {
    const document = {
      id: "document-b03",
      ncf: "B0300000001",
      supplier_name: "Proveedor",
      issue_date: "2026-12-01",
      expense_type: 2,
      currency: "DOP",
      record_status: "active",
      document_kind: "debit_note",
      amount_goods: 300,
      amount_services: 0,
      itbis_facturado: 30,
      isc: 0,
      other_taxes: 0,
      legal_tip: 0,
      payables: []
    };
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: document, error: null })
    };
    serverMock.mockResolvedValue({ from: () => query, rpc: rpcMock });

    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: document.id }) });
    const rendered = text(result);

    expect(rendered).toContain("Comprobante fiscal");
    expect(rendered).toContain("Total de la nota de débito");
    expect(rendered).toContain("330");
    expect(rendered).toContain("Aplicado -");
    expect(rendered).toContain("Pendiente -");
    expect(hrefs(result)).not.toContain("/finance");
    expect(panelProps(result)).toContainEqual({
      sources: [{ sourceType: "supplier_tax_document", sourceId: document.id }],
      journalHref: "/accounting/journal"
    });
  });
});
