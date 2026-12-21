import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
import * as XLSX from "xlsx";

const { requireActiveDealerMock, createSupabaseServerClientMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn()
}));

vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));

import { GET } from "@/app/api/finance/movements/export/route";

describe("finance monthly movement export route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    createSupabaseServerClientMock.mockRejectedValue(new Error("No debe consultar la base de datos"));
  });

  it("denies roles without finance access before querying account data", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "sales", dealer_id: "dealer-1" } });

    const response = await GET(new Request(
      "https://erp.example.test/api/finance/movements/export?bank_account_id=bank-1&from=2026-03-01&to=2026-03-31"
    ));

    expect(response.status).toBe(403);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it("allows viewer through finance permission and validates monthly dates before database access", async () => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "viewer", dealer_id: "dealer-1" } });

    const response = await GET(new Request(
      "https://erp.example.test/api/finance/movements/export?bank_account_id=bank-1&from=2026-02-30&to=2026-03-31"
    ));

    expect(response.status).toBe(400);
    expect(createSupabaseServerClientMock).not.toHaveBeenCalled();
  });

  it.each(["csv", "xlsx"] as const)("exports a 200 %s with account and movement data", async (format) => {
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
    const account = {
      id: "bank-1",
      name: "Cuenta Principal",
      opening_balance_cents: 100_000
    };
    const movement = {
      id: "movement-1",
      date: "2026-03-12",
      created_at: "2026-03-12T12:00:00.000Z",
      type: "income",
      amount: 25,
      document_number: "REC-1",
      reference: null,
      category: "Depósito",
      note: null,
      counterparty: "Cliente",
      record_status: "active",
      transaction_concepts: { name: "Cobro de alquiler" }
    };
    const duplicateLines = [
      { id: "line-current", matched_transaction_id: "movement-1", status: "matched" },
      { id: "line-history", matched_transaction_id: "movement-1", status: "matched" }
    ];
    let statementLineFilters: string[] = [];
    let statementTransactionIds: string[] = [];
    const from = vi.fn((table: string) => {
      const filters: string[] = [];
      const builder = {
        select: vi.fn(),
        eq: vi.fn(),
        order: vi.fn(),
        not: vi.fn(),
        in: vi.fn(),
        maybeSingle: vi.fn().mockResolvedValue({ data: account, error: null }),
        range: vi.fn().mockResolvedValue({
          data: table === "transactions" ? [movement] : duplicateLines,
          error: null
        })
      };
      builder.select.mockReturnValue(builder);
      builder.eq.mockImplementation((column: string) => {
        filters.push(column);
        if (table === "bank_statement_lines") statementLineFilters = filters;
        return builder;
      });
      builder.order.mockReturnValue(builder);
      builder.not.mockReturnValue(builder);
      builder.in.mockImplementation((_column: string, values: string[]) => {
        statementTransactionIds = values;
        return builder;
      });
      return builder;
    });
    createSupabaseServerClientMock.mockResolvedValue({ from });

    const response = await GET(new Request(
      `https://erp.example.test/api/finance/movements/export?bank_account_id=bank-1&from=2026-03-01&to=2026-03-31&format=${format}`
    ));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain(format === "csv" ? "text/csv" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(response.headers.get("Content-Disposition")).toContain(`filename="movimientos-Cuenta-Principal-2026-03.${format}"`);
    if (format === "csv") {
      const bytes = new Uint8Array(await response.arrayBuffer());
      expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
      const csv = new TextDecoder().decode(bytes.slice(3));
      expect(csv).toContain('"Fecha","Tipo","Número"');
      expect(csv).toContain('"2026-03-12","income","REC-1"');
      expect(csv).toContain('"En conflicto"');
      expect(csv).toContain('"Cobro de alquiler"');
    } else {
      const workbook = XLSX.read(await response.arrayBuffer(), { type: "array" });
      const sheet = workbook.Sheets["Movimientos"]!;
      expect(XLSX.utils.sheet_to_json(sheet, { header: 1 })[0]).toContain("Fecha");
      expect(sheet["G2"]?.v).toBe(0);
      expect(sheet["H2"]?.v).toBe(25);
      expect(sheet["K2"]?.v).toBe("En conflicto");
    }
    expect(statementLineFilters).toEqual(["dealer_id"]);
    expect(statementTransactionIds).toEqual(["movement-1"]);
  });
});
