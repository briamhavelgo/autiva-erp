import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireActiveDealer: vi.fn(),
  createSupabaseServerClient: vi.fn(),
  tablesRead: [] as string[],
  filters: [] as Array<[string, string, unknown]>
}));

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({ requireActiveDealer: mocks.requireActiveDealer, logAudit: vi.fn() }));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: mocks.createSupabaseServerClient,
  decryptPii: () => "999999992"
}));
vi.mock("@autiva/database/supabase-admin", () => ({ createSupabaseAdminClient: vi.fn() }));

import { GET } from "@/app/api/ncf/export607/route";

const SALES_TABLES = ["dealers", "invoices"];

const invoice = {
  id: "inv-1",
  ncf: "B0100000001",
  ncf_type: "B01",
  issue_date: "2026-09-20",
  currency: "DOP",
  total: 354,
  payment_method: "transfer",
  customer_snapshot: { document_enc: "cifrado", document_type: "rnc" },
  invoice_lines: [{ amount: 300, is_exempt: false }],
  sale_orders: null
};

/** Cliente falso que anota cada tabla leída y rechaza cualquiera que no sea de ventas. */
function fakeClient() {
  return {
    from(table: string) {
      mocks.tablesRead.push(table);
      if (!SALES_TABLES.includes(table)) throw new Error(`El 607 leyó una tabla que no es de ventas: ${table}`);
      const query: Record<string, unknown> = {};
      for (const name of ["select", "order"]) query[name] = () => query;
      for (const name of ["eq", "gte", "lt"]) {
        query[name] = (column: string, value: unknown) => {
          mocks.filters.push([name, column, value]);
          return query;
        };
      }
      query.maybeSingle = async () => ({ data: { issuer_document: "101010101" }, error: null });
      query.range = async () => ({ data: table === "invoices" ? [invoice] : [], error: null });
      return query;
    }
  };
}

function request(period: string) {
  const url = new URL(`http://localhost/api/ncf/export607?period=${period}&preview=1`);
  return { nextUrl: url } as unknown as Parameters<typeof GET>[0];
}

describe("607: solo comprobantes de venta", () => {
  beforeEach(() => {
    mocks.tablesRead.length = 0;
    mocks.filters.length = 0;
    mocks.requireActiveDealer.mockResolvedValue({ dealer: { id: "dealer-a" }, profile: { id: "user-1", role: "owner", dealer_id: "dealer-a" } });
    mocks.createSupabaseServerClient.mockResolvedValue(fakeClient());
  });

  it("la vista previa lee solo facturas de venta y nunca órdenes de compra, compras ni cotizaciones", async () => {
    const response = await GET(request("202609"));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ ready: true, records: 1 });
    // Si alguien conecta una compra (purchase_orders, supplier_tax_documents, quotes…) al 607, el cliente falso lanza y este test falla.
    expect(new Set(mocks.tablesRead)).toEqual(new Set(SALES_TABLES));
  });

  it("solo toma facturas emitidas dentro del mes pedido", async () => {
    await GET(request("202609"));

    expect(mocks.filters).toEqual(expect.arrayContaining([
      ["eq", "dealer_id", "dealer-a"],
      ["eq", "status", "emitted"],
      ["gte", "issue_date", "2026-09-01"],
      ["lt", "issue_date", "2026-10-01"]
    ]));
  });
});
