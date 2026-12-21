import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import type { ReactElement } from "react";

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  generateArtifact: vi.fn(),
  renderToBuffer: vi.fn(),
  renderedDocument: null as ReactElement<{ draftLabel?: string | null }> | null,
  status: "draft"
}));

function rowsFor(table: string) {
  if (table === "sale_orders") {
    return {
      id: "order-1",
      dealer_id: "dealer-1",
      status: mocks.status,
      order_no: "SO-1",
      sale_date: "2026-11-18",
      sale_currency: "DOP",
      sale_price: 1000,
      total: 1000,
      down_payment: 100,
      financed_amount: 800,
      dealer_financed_amount: 0,
      trade_in_amount: 0,
      customers: { full_name: "Test Customer", cedula_enc: null, rnc_enc: null, address: null, phone: null },
      vehicles: null,
      profiles: null,
      notes: null
    };
  }
  if (table === "dealers") return { name: "Dealer", legal_name: null, rnc: null, address: null, phone: null, email: null, logo_url: null };
  if (table === "sale_order_financing_legs") return [{ principal: 800 }];
  return [];
}

vi.mock("@autiva/auth", () => ({
  requireActiveDealer: async () => ({ profile: { dealer_id: "dealer-1", role: "owner" }, user: { id: "user-1" } })
}));
vi.mock("@autiva/database", () => ({
  createSupabaseServerClient: async () => ({ from: mocks.from }),
  decryptPii: vi.fn()
}));
vi.mock("@autiva/database/supabase-admin", () => ({
  createSupabaseAdminClient: () => ({ from: mocks.from, rpc: vi.fn(async () => ({ data: null, error: null })) })
}));
vi.mock("@react-pdf/renderer", () => ({
  renderToBuffer: mocks.renderToBuffer,
  StyleSheet: { create: (styles: unknown) => styles },
  Document: "Document",
  Page: "Page",
  Text: "Text",
  View: "View",
  Image: "Image"
}));
vi.mock("@/lib/sale-document-artifacts", () => ({
  createSupabaseArtifactStore: () => ({
    findApprovedTemplateVersion: async () => ({
      id: "template-1",
      version_no: 1,
      file_path: "template.md",
      variables: { renderer: "structured_cuadre" }
    }),
    downloadArtifact: async () => new TextEncoder().encode("Cuadre")
  }),
  generateSaleDocumentArtifact: mocks.generateArtifact
}));

import { POST } from "@/app/api/sales/[orderId]/documents/[code]/pdf/route";

describe("sale document PDF handler draft reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockImplementation((table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        or: () => query,
        order: () => query,
        maybeSingle: async () => ({ data: rowsFor(table), error: null }),
        then: (resolve: (value: { data: unknown; error: null }) => unknown) =>
          Promise.resolve({ data: rowsFor(table), error: null }).then(resolve)
      };
      return query;
    });
    mocks.generateArtifact.mockImplementation(async ({ render }: { render: () => Promise<Uint8Array> }) => {
      await render();
      return { id: "artifact-1" };
    });
    mocks.renderToBuffer.mockImplementation(async (element: ReactElement) => {
      mocks.renderedDocument = element as ReactElement<{ draftLabel?: string | null }>;
      return new Uint8Array([1, 2, 3]);
    });
  });

  async function emit(status: string) {
    mocks.status = status;
    return POST(new Request("http://localhost", { method: "POST" }), {
      params: Promise.resolve({ orderId: "order-1", code: "cuadre_operacion" })
    });
  }

  it("emite un cuadre de borrador descuadrado con banda BORRADOR, no 409", async () => {
    const response = await emit("draft");

    expect(response.status).toBe(200);
    expect(mocks.generateArtifact).toHaveBeenCalledOnce();
    expect(mocks.renderedDocument?.props.draftLabel).toBe("BORRADOR");
  });

  it("rechaza con 409 un cuadre definitivo descuadrado", async () => {
    const response = await emit("confirmed");

    expect(response.status).toBe(409);
    expect(mocks.generateArtifact).not.toHaveBeenCalled();
  });
});
