import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const { activeDealerMock, serverClientMock } = vi.hoisted(() => ({
  activeDealerMock: vi.fn(),
  serverClientMock: vi.fn()
}));
vi.mock("@autiva/auth", () => ({ requireActiveDealer: activeDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: serverClientMock }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: { href: string; children: unknown }) => createElement("a", { href, ...props }, children as never) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@autiva/ui/components", () => ({ Button: "button", Input: "input", Label: "label" }));
vi.mock("@/components/data-table", () => ({
  DataTable: ({ data, columns }: { data: object[]; columns: { key: string; cell: (row: never) => unknown }[] }) =>
    createElement("table", null, data.map((row, index) => createElement("tr", { key: index }, columns.map((column) =>
      createElement("td", { key: column.key }, column.cell(row as never) as never)
    ))))
}));
vi.mock("@/components/form-dialog", () => ({ FormDialog: () => null }));
vi.mock("@/components/role-gate", () => ({ RoleGate: ({ children }: { children: unknown }) => children }));
vi.mock("@/lib/templates/excel-generator", () => ({ triggerDownload: vi.fn() }));
vi.mock("@/app/(dashboard)/impuestos/606/actions", () => ({ recordSupplierTax606ReportAction: vi.fn(), voidSupplierTaxDocumentAction: vi.fn(), voidSupplierTaxPaymentAction: vi.fn() }));

import { Ncf606Client } from "@/app/(dashboard)/impuestos/606/606-client";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";

describe("navegación contable de documentos", () => {
  it("el rol Ventas no recibe el panel financiero ni dispara lecturas contables", async () => {
    activeDealerMock.mockResolvedValue({ profile: { role: "sales", dealer_id: "dealer-1" } });
    const result = await JournalEntryPanel({
      sources: [{ sourceType: "invoice_revenue", sourceId: "invoice-1" }],
      journalHref: "/accounting/journal"
    });
    expect(result).toBeNull();
    expect(serverClientMock).not.toHaveBeenCalled();
  });

  it("enlaza el listado 606 al detalle por supplier_tax_documents.id, no por pago fiscal", () => {
    const html = renderToStaticMarkup(createElement(Ncf606Client, {
      documents: [{ id: "supplier-document-606", ncf: "B0100000001", kind: "invoice", modified_ncf: null, supplier_name: "Proveedor", issue_date: "2026-01-01", currency: "DOP", total: 100, ecf_status: "", record_status: "active", source_mime: "application/pdf", exchange_rate: 1 }],
      payments: [{ id: "fiscal-payment-row", document_id: "supplier-document-606", payment_id: "payment-1", paid_at: "2026-01-02", amount_paid: 100, currency: "DOP", itbis_retained: 0, isr_retained: 0, record_status: "active", void_reason: null }],
      reports: [], role: "finance", listPeriod: "", listNotice: null
    }));
    expect(html).toContain('href="/finance/expenses/supplier-document-606"');
    expect(html).not.toContain('href="/finance/expenses/fiscal-payment-row"');
  });
});
