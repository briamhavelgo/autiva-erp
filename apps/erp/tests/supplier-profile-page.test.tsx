import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createSupabaseServerClient: vi.fn(),
  creditBalanceCalls: 0,
  settlementCalls: 0,
  documentReads: 0,
  linkedDocumentId: null as string | null,
  hideRecentDocuments: false,
  role: "finance"
}));

vi.mock("@autiva/auth", () => ({
  requireActiveDealer: async () => ({ profile: { dealer_id: "dealer-1", role: mocks.role } })
}));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("notFound"); } }));
vi.mock("next/link", () => ({ default: ({ children }: { children: unknown }) => children }));
vi.mock("@autiva/ui/components", () => Object.fromEntries(
  ["Badge", "Button", "Card", "CardContent", "CardHeader", "CardTitle", "Table", "TableBody", "TableCell", "TableHead", "TableHeader", "TableRow"]
    .map((name) => [name, ({ children }: { children: unknown }) => children])
));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/status-badge", () => ({
  StatusBadge: ({ value, labels }: { value: string; labels: Record<string, string> }) => labels[value]
}));
vi.mock("../src/app/(dashboard)/finance/suppliers/supplier-profile-dialog", () => ({ SupplierProfileDialog: () => null }));
vi.mock("@/lib/user-permissions", async () => {
  const { resolvePermissions } = await import("@/lib/effective-permissions");
  // Solo lectura: el perfil del proveedor no ofrece acciones de escritura en estas pruebas.
  return { getPermissions: async () => new Set([...resolvePermissions(mocks.role)].filter((key) => key.endsWith(".view"))) };
});

import SupplierProfilePage from "../src/app/(dashboard)/finance/suppliers/[id]/page";

const supplier = {
  id: "supplier-1", name: "Proveedor", rnc: null, is_active: true, supplier_type: "formal",
  default_expense_type: null, isr_retention_type: null, contact_name: null, phone: null,
  phone_secondary: null, email: null, address: null, payment_terms_days: null,
  itbis_retention_pct: 0, is_foreign: false
};
const document = {
  id: "note-1", ncf: "B0400000001", issue_date: "2026-11-01", currency: "DOP",
  record_status: "active", document_kind: "credit_note", amount_goods: 100,
  amount_services: 0, itbis_facturado: 0, isc: 0, other_taxes: 0, legal_tip: 0
};

function query(data: unknown) {
  const result = { data, count: Array.isArray(data) ? data.length : null, error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit", "in"]) chain[method] = () => chain;
  chain.maybeSingle = async () => result;
  chain.then = (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve);
  return chain;
}

describe("SupplierProfilePage", () => {
  beforeEach(() => {
    mocks.creditBalanceCalls = 0;
    mocks.settlementCalls = 0;
    mocks.documentReads = 0;
    mocks.linkedDocumentId = null;
    mocks.hideRecentDocuments = false;
    mocks.role = "finance";
    mocks.createSupabaseServerClient.mockResolvedValue({
      from: (table: string) => {
        const documentRead = table === "supplier_tax_documents" ? ++mocks.documentReads : 0;
        return query(
          table === "suppliers" ? supplier
            : table === "supplier_bank_accounts" ? null
              : table === "supplier_tax_documents" ? mocks.hideRecentDocuments && documentRead === 1 ? [] : [document]
                : table === "payables" ? [{
                  id: "payable-1", description: "Factura", amount: 1000, currency: "DOP",
                  status: "open", due_date: null, supplier_tax_document_id: mocks.linkedDocumentId
                }] : []
        );
      },
      rpc: async (name: string) => {
        if (name === "get_payable_settlement_totals") {
          mocks.settlementCalls += 1;
          return { data: [{ payable_id: "payable-1", settled_amount: 850 }], error: null };
        }
        mocks.creditBalanceCalls += 1;
        const applied = mocks.creditBalanceCalls === 1 ? 0 : 50;
        return {
          data: [
            { note_id: null, currency: "DOP", amount: null, applied_amount: null, available_amount: 100 - applied },
            { note_id: "note-1", currency: "DOP", amount: 100, applied_amount: applied, available_amount: 100 - applied }
          ],
          error: null
        };
      }
    });
  });

  it("usa los saldos de la RPC nuevos en cada recarga de la ficha", async () => {
    const params = Promise.resolve({ id: "supplier-1" });
    const first = renderToStaticMarkup(await SupplierProfilePage({ params }));
    const second = renderToStaticMarkup(await SupplierProfilePage({ params }));

    expect(first).toContain("Sin aplicar");
    expect(second).toContain("Parcialmente aplicada");
    expect(mocks.creditBalanceCalls).toBe(2);
  });

  it("viewer ve el saldo CxP consolidado, pero no consulta notas activas ni detalle fiscal", async () => {
    mocks.role = "viewer";
    mocks.linkedDocumentId = "note-1";

    const html = renderToStaticMarkup(await SupplierProfilePage({ params: Promise.resolve({ id: "supplier-1" }) }));

    expect(html).toContain("RD$150");
    expect(html).not.toContain("B0400000001");
    expect(mocks.documentReads).toBe(0);
    expect(mocks.creditBalanceCalls).toBe(0);
    expect(mocks.settlementCalls).toBe(1);
  });

  it("finance conserva la consulta de documentos fiscales vinculados", async () => {
    mocks.linkedDocumentId = "note-1";
    mocks.hideRecentDocuments = true;

    await SupplierProfilePage({ params: Promise.resolve({ id: "supplier-1" }) });

    expect(mocks.documentReads).toBe(2);
    expect(mocks.creditBalanceCalls).toBe(1);
  });
});
