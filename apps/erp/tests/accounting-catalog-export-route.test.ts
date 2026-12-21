import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import * as XLSX from "xlsx";

const { requireActiveDealerMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));

import { GET } from "@/app/api/accounting/catalog/export/route";

type Row = {
  id: string;
  parent_id: string | null;
  code: string;
  name: string;
  group_key: string;
  level: number;
  is_postable: boolean;
  is_active: boolean;
};

const rows: Row[] = [
  { id: "a", parent_id: null, code: "1", name: "Activo", group_key: "asset", level: 1, is_postable: false, is_active: true },
  { id: "b", parent_id: "a", code: "0101", name: "Caja", group_key: "asset", level: 2, is_postable: true, is_active: true },
  { id: "c", parent_id: null, code: "2", name: "Antiguo", group_key: "liability", level: 1, is_postable: false, is_active: false }
];

function createQuery(result: { data: Row[] | null; error: { message: string } | null }) {
  const query: Record<string, ReturnType<typeof vi.fn>> = {};
  query.select = vi.fn(() => query);
  query.eq = vi.fn(() => query);
  query.order = vi.fn(() => query);
  query.range = vi.fn(async () => result);
  return query;
}

function setup(role: string, data: Row[] = rows) {
  requireActiveDealerMock.mockResolvedValue({ profile: { role, dealer_id: "dealer-a" } });
  const query = createQuery({ data, error: null });
  createSupabaseServerClientMock.mockResolvedValue({ from: vi.fn(() => query) });
  return query;
}

const call = (qs: string) => GET(new Request(`http://localhost/api/accounting/catalog/export?${qs}`));

describe("GET /api/accounting/catalog/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("403 para rol sin finanzas y sin consultar la base", async () => {
    const query = setup("sales");

    const response = await call("format=pdf");

    expect(response.status).toBe(403);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
    expect(query.range).not.toHaveBeenCalled();
  });

  it("400 para format inválido", async () => {
    setup("finance");

    const response = await call("format=csv");

    expect(response.status).toBe(400);
  });

  it("xlsx para viewer, con dealer de sesión y código como texto", async () => {
    const query = setup("viewer");

    const response = await call("format=xlsx&status=all&dealer_id=dealer-b");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    expect(query.eq).toHaveBeenCalledWith("dealer_id", "dealer-a");
    expect(query.eq).not.toHaveBeenCalledWith("dealer_id", "dealer-b");

    const workbook = XLSX.read(new Uint8Array(await response.arrayBuffer()), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.A4.v).toBe(1);
    expect(sheet.B5.t).toBe("s");
    expect(sheet.B5.v).toBe("0101");
    // Con status=all la cuenta inactiva sigue en el archivo.
    expect(sheet.C6.v).toBe("Antiguo");
  });

  it("status=active filtra is_active y devuelve xlsx", async () => {
    const query = setup("finance");

    const response = await call("format=xlsx&status=active");

    expect(response.status).toBe(200);
    expect(query.eq).toHaveBeenCalledWith("is_active", true);
    const workbook = XLSX.read(new Uint8Array(await response.arrayBuffer()), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.C6).toBeUndefined();
  });

  it("genera un PDF no vacío", async () => {
    setup("finance");

    const response = await call("format=pdf");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(0);
    expect(new TextDecoder().decode(bytes.subarray(0, 5))).toBe("%PDF-");
  });

  it("estado vacío devuelve 200 sin error", async () => {
    setup("finance", []);

    const response = await call("format=xlsx");

    expect(response.status).toBe(200);
    const workbook = XLSX.read(new Uint8Array(await response.arrayBuffer()), { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]!]!;
    expect(sheet.A3.v).toBe("Nivel");
    expect(sheet.A4).toBeUndefined();
  });

  it("413 cuando el catálogo supera 10,000 cuentas", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-a" } });
    const big: Row[] = Array.from({ length: 10_001 }, (_, index) => ({
      ...rows[1]!,
      id: `a${index}`,
      code: String(index).padStart(6, "0")
    }));
    const query = createQuery({ data: null, error: null });
    query.range!.mockImplementation(async (from: number, to: number) => ({
      data: big.slice(from, to + 1),
      error: null
    }));
    createSupabaseServerClientMock.mockResolvedValue({ from: vi.fn(() => query) });

    const response = await call("format=xlsx");

    expect(response.status).toBe(413);
    expect(await response.text()).toBe("El catálogo supera el máximo de 10,000 cuentas");
  });
});
