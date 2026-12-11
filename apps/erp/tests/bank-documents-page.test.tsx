import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActiveDealer: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  loadBankDocuments: vi.fn(),
  loadUsedCheckNumbers: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: mocks.createSupabaseServerClient }));
vi.mock("@/components/page-header", () => ({ PageHeader: () => null }));
vi.mock("../src/app/(dashboard)/finance/documents/documents-client", () => ({ DocumentsClient: () => null }));
vi.mock("@/lib/bank-documents-server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/bank-documents-server")>()),
  loadBankDocuments: mocks.loadBankDocuments,
  loadUsedCheckNumbers: mocks.loadUsedCheckNumbers
}));

import BankDocumentsPage from "../src/app/(dashboard)/finance/documents/page";

function emptyQuery() {
  const query = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: () => query,
    then: (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(resolve)
  };
  return query;
}

describe("BankDocumentsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireActiveDealer.mockResolvedValue({ profile: { dealer_id: "dealer-1", role: "finance" } });
    mocks.createSupabaseServerClient.mockResolvedValue({ from: () => emptyQuery(), rpc: () => Promise.resolve({ data: [], error: null }) });
    mocks.loadBankDocuments.mockRejectedValue(Object.assign(new Error("database details"), {
      code: "BANK_DOCUMENTS_LIMIT_EXCEEDED"
    }));
    mocks.loadUsedCheckNumbers.mockResolvedValue(new Map());
  });

  it("muestra cómo acotar la consulta sin presentar resultados parciales", async () => {
    const page = await BankDocumentsPage({ searchParams: Promise.resolve({ status: "issued" }) });
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Acota por fecha, cuenta u otros filtros");
    expect(html).toContain('role="alert"');
    expect(html).not.toContain("Error");
  });
});
