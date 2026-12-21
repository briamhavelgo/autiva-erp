import { beforeEach, describe, expect, it, vi } from "vitest";
import { isValidElement, type ReactNode } from "react";

const { dealerMock, serverMock, panelMock, notFoundMock, canViewFinanceMock } = vi.hoisted(() => ({
  dealerMock: vi.fn(),
  serverMock: vi.fn(),
  panelMock: vi.fn(() => null),
  notFoundMock: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  canViewFinanceMock: vi.fn(() => true)
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: dealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: serverMock, decryptPii: (value: string) => value }));
vi.mock("@/lib/user-permissions", async () => {
  const { PERMISSION_KEYS } = await import("@/lib/permission-catalog");
  return { getPermissions: async () => new Set<string>(canViewFinanceMock() ? PERMISSION_KEYS : []) };
});
vi.mock("@/components/accounting/journal-entry-panel", () => ({ JournalEntryPanel: panelMock }));
vi.mock("next/navigation", () => ({ notFound: notFoundMock }));
vi.mock("next/image", () => ({ default: () => null }));
vi.mock("qrcode", () => ({ default: { toDataURL: vi.fn() } }));
vi.mock("@autiva/ui/components", () => ({
  Button: "button",
  Card: "section",
  CardContent: "div",
  CardHeader: "header",
  CardTitle: "h2"
}));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/status-badge", () => ({ StatusBadge: () => null }));
vi.mock("@/lib/format", () => ({ fmtDate: () => "", formatCedula: (v: string) => v, formatCurrencyLabel: () => "", formatPhoneList: (v: string) => v, formatRnc: (v: string) => v, fmtMoney: (amount: number) => String(amount), fmtMoneyDecimal: () => "" }));
vi.mock("@/lib/expense-invoices", () => ({ EXPENSE_STATUS_LABELS: {}, EXPENSE_STATUS_VARIANTS: {}, expenseInvoiceStatus: () => "paid" }));
vi.mock("@/lib/fiscal-document", () => ({ NCF_DESCRIPTORS: {}, resolveCustomer: () => ({ full_name: "Cliente" }), resolveIssuer: () => ({ name: "Dealer" }) }));
vi.mock("@/lib/dgii-608-types", () => ({ CANCELLATION_TYPE_LABELS: {} }));
vi.mock("@/lib/ecf", () => ({ ecfInvoiceTotalInDop: () => 0 }));
vi.mock("./adjustments-panel", () => ({ AdjustmentsPanel: () => null }));
vi.mock("./cancel-invoice", () => ({ CancelInvoiceDialog: () => null }));
vi.mock("./ecf-panel", () => ({ EcfActions: () => null }));

import InvoicePage from "@/app/invoices/[id]/page";
import ReceivableDetailPage from "@/app/(dashboard)/finance/receivables/[id]/page";
import ExpenseInvoiceDetailPage from "@/app/(dashboard)/finance/expenses/[id]/page";
import PayablePaymentDetailPage from "@/app/(dashboard)/finance/payables/[id]/page";

const queryFilters: Array<[string, string, unknown]> = [];
const querySelects: Array<[string, string]> = [];
function queryResult(table: string, results: Record<string, unknown>) {
  const value = results[table] ?? null;
  const query: Record<string, unknown> = {
    select: (columns: string) => { querySelects.push([table, columns]); return query; },
    eq: (column: string, filter: unknown) => { queryFilters.push([table, column, filter]); return query; },
    order: () => query,
    maybeSingle: async () => ({ data: value, error: null }),
    then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: Array.isArray(value) ? value : [], error: null }).then(resolve)
  };
  return query;
}

function configureDb(results: Record<string, unknown>) {
  serverMock.mockResolvedValue({ from: (table: string) => queryResult(table, results), rpc: async () => ({ data: [], error: null }) });
}

function panels(node: ReactNode): Array<{ sources: Array<{ sourceType: string; sourceId: string }>; journalHref: string }> {
  if (Array.isArray(node)) return node.flatMap(panels);
  if (!isValidElement<{ children?: ReactNode }>(node)) return [];
  return [
    ...(node.type === panelMock ? [node.props as { sources: Array<{ sourceType: string; sourceId: string }>; journalHref: string }] : []),
    ...panels(node.props.children)
  ];
}

function treeText(node: ReactNode): string {
  if (Array.isArray(node)) return node.map(treeText).join(" ");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (!isValidElement<{ children?: ReactNode }>(node)) return "";
  return treeText(node.props.children);
}

function hrefs(node: ReactNode): string[] {
  if (Array.isArray(node)) return node.flatMap(hrefs);
  if (!isValidElement<{ children?: ReactNode; href?: string }>(node)) return [];
  return [
    ...(typeof node.props.href === "string" ? [node.props.href] : []),
    ...hrefs(node.props.children)
  ];
}

function panelParentClass(node: ReactNode, parentClass = ""): string | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = panelParentClass(child, parentClass);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (!isValidElement<{ children?: ReactNode; className?: string }>(node)) return undefined;
  if (node.type === panelMock) return parentClass;
  return panelParentClass(node.props.children, node.props.className ?? parentClass);
}

describe("diario en detalles de documentos", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryFilters.length = 0;
    querySelects.length = 0;
    dealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
  });

  it("una factura integra ingresos y costo por el ID de factura, aun cuando solo haya asiento de uno", async () => {
    configureDb({
      invoices: { id: "invoice-1", status: "issued", ncf: "B0100000001", ncf_type: "B01", currency: "DOP", fee_breakdown: [], invoice_lines: [], sale_orders: null, subtotal: 100, itbis: 18, total: 118 },
      adjustments: []
    });
    const result = await InvoicePage({ params: Promise.resolve({ id: "invoice-1" }) });
    expect(panels(result)).toContainEqual({ sources: [
      { sourceType: "invoice_revenue", sourceId: "invoice-1" },
      { sourceType: "invoice_cost", sourceId: "invoice-1" }
    ], journalHref: "/accounting/journal" });
  });

  it("oculta el panel contable al imprimir, sin ocultar el comprobante", async () => {
    configureDb({
      invoices: { id: "invoice-1", status: "issued", ncf: "B0100000001", ncf_type: "B01", currency: "DOP", fee_breakdown: [], invoice_lines: [], sale_orders: null, subtotal: 100, itbis: 18, total: 118 },
      adjustments: []
    });
    const result = await InvoicePage({ params: Promise.resolve({ id: "invoice-1" }) });
    expect(panelParentClass(result)).toContain("print:hidden");
    const articles = (function collect(node: ReactNode): Array<{ props: { className?: string; "aria-label"?: string } }> {
      if (Array.isArray(node)) return node.flatMap(collect);
      if (!isValidElement<{ children?: ReactNode; className?: string; "aria-label"?: string }>(node)) return [];
      return [...(node.type === "article" ? [node] : []), ...collect(node.props.children)];
    })(result);
    expect(articles.some((article) => article.props["aria-label"]?.startsWith("FACTURA") && !article.props.className?.includes("print:hidden"))).toBe(true);
  });

  it("cada cobro CxC usa el ID del pago efectivo, nunca el de la cuenta", async () => {
    configureDb({
      receivables: { id: "receivable-1", total: 200, principal: 200, interest: 0, start_date: "2026-01-01", term_months: 1, status: "active", customers: null, sale_orders: null },
      amortizations: [],
      payments: [{ id: "payment-1", date: "2026-01-01", created_at: "2026-01-01", amount: 50 }, { id: "payment-2", date: "2026-01-02", created_at: "2026-01-02", amount: 50 }],
      cash_boxes: [],
      bank_accounts: []
    });
    const result = await ReceivableDetailPage({ params: Promise.resolve({ id: "receivable-1" }) });
    expect(panels(result).map((panel) => panel.sources)).toEqual([
      [{ sourceType: "payment_collection", sourceId: "payment-1" }],
      [{ sourceType: "payment_collection", sourceId: "payment-2" }]
    ]);
  });

  it("conserva solo pagos activos en la lista y carga IDs mínimos de todos para el diario si tiene permiso", async () => {
    configureDb({
      receivables: { id: "receivable-1", total: 200, principal: 200, interest: 0, start_date: "2026-01-01", term_months: 1, status: "active", customers: null, sale_orders: null },
      amortizations: [],
      payments: [
        { id: "payment-active", date: "2026-01-01", created_at: "2026-01-01", amount: 50, record_status: "active" },
        { id: "payment-voided", date: "2025-12-31", created_at: "2025-12-31", amount: 30, record_status: "voided" }
      ],
      cash_boxes: [],
      bank_accounts: []
    });

    const result = await ReceivableDetailPage({ params: Promise.resolve({ id: "receivable-1" }) });

    expect(panels(result).map((panel) => panel.sources)).toEqual([
      [{ sourceType: "payment_collection", sourceId: "payment-active" }],
      [{ sourceType: "payment_collection", sourceId: "payment-voided" }]
    ]);
    expect(queryFilters).toContainEqual(["payments", "record_status", "active"]);
    expect(querySelects).toContainEqual(["payments", "id"]);
  });

  it("no busca ni presenta asientos de pagos anulados sin permiso de lectura financiera", async () => {
    canViewFinanceMock.mockReturnValue(false);
    configureDb({
      receivables: { id: "receivable-1", total: 200, principal: 200, interest: 0, start_date: "2026-01-01", term_months: 1, status: "active", customers: null, sale_orders: null },
      amortizations: [],
      payments: [{ id: "payment-active", date: "2026-01-01", created_at: "2026-01-01", amount: 50 }],
      cash_boxes: [],
      bank_accounts: []
    });

    const result = await ReceivableDetailPage({ params: Promise.resolve({ id: "receivable-1" }) });

    expect(panels(result)).toEqual([]);
    expect(querySelects.some(([table, columns]) => table === "payments" && columns === "id")).toBe(false);
  });

  it("el detalle 606 reutilizado integra el asiento por supplier_tax_document.id", async () => {
    configureDb({
      supplier_tax_documents: { id: "document-606", ncf: "B0100000001", supplier_name: "Proveedor", issue_date: "2026-01-01", expense_type: 2, currency: "DOP", expense_account_id: null, record_status: "active", payables: [{ id: "payable-1", amount: 100, status: "paid", due_date: null }] }
    });
    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: "document-606" }) });
    expect(panels(result)).toContainEqual({ sources: [{ sourceType: "supplier_tax_document", sourceId: "document-606" }], journalHref: "/accounting/journal" });
    expect(queryFilters).toContainEqual(["supplier_tax_documents", "dealer_id", "dealer-1"]);
    expect(hrefs(result)).toContain("/finance");
    expect(hrefs(result)).toContain("/impuestos/606");
  });

  it("abre un documento 606 del dealer aunque no tenga CxP y conserva su panel contable", async () => {
    configureDb({
      supplier_tax_documents: {
        id: "document-without-payable", ncf: "B0100000001", supplier_name: "Proveedor independiente",
        issue_date: "2026-01-01", expense_type: 2, currency: "DOP", amount_goods: 250, amount_services: 0,
        itbis_facturado: 25, isc: 0, other_taxes: 0, legal_tip: 0, record_status: "active",
        payables: []
      }
    });

    const result = await ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: "document-without-payable" }) });

    expect(notFoundMock).not.toHaveBeenCalled();
    expect(panels(result)).toContainEqual({
      sources: [{ sourceType: "supplier_tax_document", sourceId: "document-without-payable" }],
      journalHref: "/accounting/journal"
    });
    expect(treeText(result)).toContain("Comprobante fiscal");
    expect(treeText(result)).toContain("275");
    expect(hrefs(result)).toContain("/impuestos/606");
    expect(hrefs(result)).not.toContain("/finance");
    expect(queryFilters).toContainEqual(["supplier_tax_documents", "id", "document-without-payable"]);
    expect(queryFilters).toContainEqual(["supplier_tax_documents", "dealer_id", "dealer-1"]);
    expect(querySelects.some(([, columns]) => columns.includes("payables!inner"))).toBe(false);
  });

  it("mantiene 404 para un documento 606 que no se encuentra dentro del dealer", async () => {
    configureDb({ supplier_tax_documents: null });

    await expect(ExpenseInvoiceDetailPage({ params: Promise.resolve({ id: "foreign-document" }) })).rejects.toThrow("NEXT_NOT_FOUND");

    expect(queryFilters).toContainEqual(["supplier_tax_documents", "dealer_id", "dealer-1"]);
    expect(panelMock).not.toHaveBeenCalled();
  });

  it("el detalle CxP consulta el pago dentro del tenant y usa payment.id, no el payable ni el documento", async () => {
    configureDb({
      payments: {
        id: "supplier-payment-1", date: "2026-02-01", amount: 20, currency: "DOP", method: "transfer", payable_id: "payable-1", record_status: "voided",
        payables: { description: "Factura proveedor", suppliers: { name: "Proveedor" } }
      }
    });
    const result = await PayablePaymentDetailPage({ params: Promise.resolve({ id: "supplier-payment-1" }) });
    expect(panels(result)).toContainEqual({ sources: [{ sourceType: "payment_supplier", sourceId: "supplier-payment-1" }], journalHref: "/accounting/journal" });
    expect(queryFilters).toContainEqual(["payments", "id", "supplier-payment-1"]);
    expect(queryFilters).toContainEqual(["payments", "dealer_id", "dealer-1"]);
    expect(queryFilters).toContainEqual(["payments", "payables.dealer_id", "dealer-1"]);
  });

  it("selecciona el estado del pago CxP tenant-safe y muestra el historial anulado", async () => {
    configureDb({
      payments: {
        id: "supplier-payment-voided", date: "2026-02-01", amount: 20, currency: "DOP", method: "transfer", payable_id: "payable-1", record_status: "voided",
        payables: { description: "Factura proveedor", suppliers: { name: "Proveedor" } }
      }
    });

    const result = await PayablePaymentDetailPage({ params: Promise.resolve({ id: "supplier-payment-voided" }) });

    const text = JSON.stringify(result);
    expect(text).toContain("Anulado");
    expect(queryFilters).toContainEqual(["payments", "dealer_id", "dealer-1"]);
    expect(queryFilters).toContainEqual(["payments", "id", "supplier-payment-voided"]);
  });
});
