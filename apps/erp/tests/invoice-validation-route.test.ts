import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());

const {
  requireActiveDealerMock,
  createSupabaseServerClientMock,
  decryptPiiMock,
  validateFiscalInvoiceMock
} = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  decryptPiiMock: vi.fn(),
  validateFiscalInvoiceMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: createSupabaseServerClientMock,
  decryptPii: decryptPiiMock
}));
vi.mock("@/lib/fiscal-accounting-validation", () => ({ validateFiscalInvoice: validateFiscalInvoiceMock }));

import { GET } from "@/app/api/invoices/[id]/validate/route";

const invoice = {
  ncf: "B0100000001",
  ncf_type: "B01",
  customer_snapshot: { full_name: "Cliente", document_type: "cedula", document_enc: "encrypted-document" },
  issuer_snapshot: null,
  issue_date: "2026-11-04",
  due_date: null,
  payment_condition: "cash",
  payment_method: "cash",
  bank_origin_destination: null,
  currency: "DOP",
  total: 100,
  invoice_lines: [],
  sale_orders: null
};

function createQuery(result: unknown) {
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.maybeSingle = vi.fn(async () => result);
  return query;
}

function createSupabase({
  invoiceResult = { data: invoice },
  dealerResult = { data: { name: "Dealer" } }
}: {
  invoiceResult?: { data: typeof invoice | null };
  dealerResult?: { data: { name: string } | null };
} = {}) {
  const queries = {
    invoices: createQuery(invoiceResult),
    dealers: createQuery(dealerResult),
    ecf_transmissions: createQuery({ data: null })
  };
  return { from: vi.fn((table: keyof typeof queries) => queries[table]) };
}

async function callRoute(id = "invoice-id") {
  return GET(new Request(`http://localhost/api/invoices/${id}/validate`), {
    params: Promise.resolve({ id })
  });
}

describe("GET /api/invoices/[id]/validate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    decryptPiiMock.mockReturnValue("12345678901");
    validateFiscalInvoiceMock.mockReturnValue({ errors: [], warnings: [] });
  });

  it.each(["finance", "sales"])("allows the %s role to validate invoices", async (role) => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role, dealer_id: "dealer-id" } });
    createSupabaseServerClientMock.mockResolvedValue(createSupabase());

    const response = await callRoute();

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(validateFiscalInvoiceMock).toHaveBeenCalledOnce();
    expect(decryptPiiMock).toHaveBeenCalledWith("encrypted-document");
    expect(await response.json()).toEqual({ errors: [], warnings: [] });
  });

  it("returns 404 before reading fiscal data for a role without NCF or sales access", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "service", dealer_id: "dealer-id" } });
    createSupabaseServerClientMock.mockResolvedValue(createSupabase());

    const response = await callRoute();

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(decryptPiiMock).not.toHaveBeenCalled();
    expect(validateFiscalInvoiceMock).not.toHaveBeenCalled();
  });

  it("keeps the existing 404 for an authorized user when the invoice is missing", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-id" } });
    createSupabaseServerClientMock.mockResolvedValue(createSupabase({ invoiceResult: { data: null } }));

    const response = await callRoute();

    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ error: "Factura no encontrada" });
    expect(validateFiscalInvoiceMock).not.toHaveBeenCalled();
  });
});
