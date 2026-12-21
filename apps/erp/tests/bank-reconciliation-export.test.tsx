import { beforeEach, describe, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { PDFParse } from "pdf-parse";
import { buildBankReconciliationSummary } from "@/lib/bank-reconciliation-summary";
import { buildBankReconciliationExportData, toBankReconciliationCsv } from "@/lib/bank-reconciliation-export";

const { requireActiveDealerMock, createSupabaseServerClientMock, loadBankReconciliationDataMock } = vi.hoisted(() => ({
  requireActiveDealerMock: vi.fn(),
  createSupabaseServerClientMock: vi.fn(),
  loadBankReconciliationDataMock: vi.fn()
}));

vi.mock("@/lib/user-permissions", async () => (await import("./helpers/session-permissions")).sessionPermissionsModule());
vi.mock("@autiva/auth", () => ({ requireActiveDealer: requireActiveDealerMock }));
vi.mock("@autiva/database", () => ({ createSupabaseServerClient: createSupabaseServerClientMock }));
vi.mock("@/lib/bank-reconciliation-data", () => ({ loadBankReconciliationData: loadBankReconciliationDataMock }));

import { GET } from "@/app/api/accounting/bank-reconciliation/export/route";

describe("bank reconciliation exports", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireActiveDealerMock.mockResolvedValue({ profile: { role: "finance", dealer_id: "dealer-1" } });
    createSupabaseServerClientMock.mockResolvedValue({
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({
            data: table === "bank_accounts" ? { name: "Cuenta demo" } : { legal_name: "Dealer demo" },
            error: null
          })
        };
        return query;
      }
    });
  });

  it("keeps the shared summary, prior transit label and every PDF/XLSX detail row", () => {
    const summary = buildBankReconciliationSummary({
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [
        { id: "prior", date: "2026-04-30", createdAt: "2026-04-30T12:00:00Z", type: "income", amount: 2, recordStatus: "active" },
        ...Array.from({ length: 121 }, (_, index) => ({
          id: `monthly-${index}`,
          date: "2026-05-15",
          createdAt: `2026-05-15T12:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}Z`,
          type: "income",
          amount: 1,
          recordStatus: "active"
        }))
      ],
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    }, "2026-05-20");

    const data = buildBankReconciliationExportData(summary);
    const csv = toBankReconciliationCsv(data, { accountName: "Cuenta demo", currency: "DOP" });

    expect(data.summaryRows).toContainEqual(["Fecha de corte", "2026-05-20"]);
    expect(data.summaryRows).toContainEqual(["Saldo en banco", "N/D"]);
    expect(data.summaryRows).toContainEqual(["Diferencia (banco − libros)", "N/D"]);
    expect(data.detailRows).toHaveLength(122);
    expect(data.detailRows[0]).toMatchObject({ section: "Tránsito anterior (estado vigente)", date: "2026-04-30" });
    expect(data.detailRows.slice(1)).toHaveLength(121);
    expect(data.detailRows.at(-1)?.date).toBe("2026-05-15");
    expect(csv).toContain('"Saldo en banco","N/D"');
    expect(csv).toContain('"Tránsito anterior (estado vigente)"');
  });

  it("exports balances and monthly totals separately from prior transit", () => {
    const summary = buildBankReconciliationSummary({
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 10_000 },
      transactions: [
        { id: "prior", date: "2026-04-30", createdAt: "2026-04-30T12:00:00Z", type: "income", amount: 5, recordStatus: "active" },
        { id: "matched", date: "2026-05-10", createdAt: "2026-05-10T12:00:00Z", type: "income", amount: 20, recordStatus: "active" },
        { id: "unmatched", date: "2026-05-11", createdAt: "2026-05-11T12:00:00Z", type: "expense", amount: 3, recordStatus: "active" }
      ],
      statementLines: [{
        id: "line-1", postedOn: "2026-05-10", lineNo: 1, balanceCents: 3_000,
        status: "matched", matchedTransactionId: "matched"
      }],
      bridgeMatches: [],
      reconciliation: null
    }, "2026-05-31");

    const data = buildBankReconciliationExportData(summary);

    expect(data.summaryRows).toContainEqual(["Saldo inicial", "105.00"]);
    expect(data.summaryRows).toContainEqual(["Saldo en libros", "122.00"]);
    expect(data.summaryRows).toContainEqual(["Saldo en banco", "30.00"]);
    expect(data.summaryRows).toContainEqual(["Diferencia (banco − libros)", "-92.00"]);
    expect(data.summaryRows).toContainEqual(["Neto conciliado", "20.00"]);
    expect(data.summaryRows).toContainEqual(["Tránsito del mes", "-3.00"]);
    expect(data.detailRows.map(({ section }) => section)).toEqual([
      "Tránsito anterior (estado vigente)", "Detalle del mes", "Detalle del mes"
    ]);
    expect(data.detailRows.slice(1).map(({ status }) => status)).toEqual(["conciliada", "sin vínculo"]);
  });

  it("separates the month detail from prior transit in the PDF, each with its own heading", async () => {
    const input = {
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [
        { id: "prior", date: "2026-04-30", createdAt: "2026-04-30T12:00:00Z", type: "income", amount: 2, recordStatus: "active", note: "PRIOR-ROW" },
        { id: "monthly-1", date: "2026-05-10", createdAt: "2026-05-10T12:00:00Z", type: "income", amount: 5, recordStatus: "active", note: "MONTHLY-ROW-A" },
        { id: "monthly-2", date: "2026-05-11", createdAt: "2026-05-11T12:00:00Z", type: "expense", amount: 1, recordStatus: "active", note: "MONTHLY-ROW-B" }
      ],
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    };
    loadBankReconciliationDataMock.mockResolvedValue(input);
    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-31&format=pdf"
    ));
    expect(response.status).toBe(200);
    const pdf = Buffer.from(await response.arrayBuffer());
    const parser = new PDFParse({ data: pdf });
    try {
      const text = (await parser.getText()).text.replace(/(?<=[A-Za-z])-\s+(?=[A-Za-z])/g, "").replace(/\s+/g, " ");
      // El detalle del mes ya no mezcla los movimientos de meses anteriores: cada grupo
      // lleva su propio encabezado con su conteo y las filas del mes no se rotulan con la sección.
      expect(text).toContain("Detalle del mes (2)");
      expect(text).toMatch(/Tr.nsito anterior \(estado vigente\) \(1\)/);
      expect(text).not.toContain("Detalle completo (3)");
      const monthlyHeading = text.indexOf("Detalle del mes (2)");
      const priorHeading = text.search(/Tr.nsito anterior \(estado vigente\) \(1\)/);
      expect(text.slice(monthlyHeading, priorHeading)).toContain("MONTHLY-ROW-A");
      expect(text.slice(monthlyHeading, priorHeading)).toContain("MONTHLY-ROW-B");
      expect(text.slice(monthlyHeading, priorHeading)).not.toContain("PRIOR-ROW");
      expect(text.slice(priorHeading)).toContain("PRIOR-ROW");
    } finally {
      await parser.destroy();
    }
  });

  it("renders every PDF row across pages and wraps long descriptions without clipping", async () => {
    const longDescription = `DESCRIPTIONSTARTTOKEN ${"texto largo de prueba ".repeat(80)} DESCRIPTIONENDTOKEN`;
    const input = {
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: Array.from({ length: 130 }, (_, index) => ({
        id: `monthly-${index}`,
        date: "2026-05-20",
        createdAt: `2026-05-20T12:${String(Math.floor(index / 60)).padStart(2, "0")}:${String(index % 60).padStart(2, "0")}Z`,
        type: "income",
        amount: 1,
        recordStatus: "active",
        note: index === 0 ? longDescription : index === 129 ? "PDF-LAST" : null
      })),
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    };
    loadBankReconciliationDataMock.mockResolvedValue(input);

    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-20&format=pdf"
    ));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(loadBankReconciliationDataMock).toHaveBeenCalledWith({
      dealerId: "dealer-1", bankAccountId: "account-1", month: "2026-05"
    });
    const pdf = Buffer.from(await response.arrayBuffer());
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const parser = new PDFParse({ data: pdf });
    try {
      const extracted = await parser.getText();
      // react-pdf hyphenates words at line breaks (e.g. DESCRIPTIO-\nNENDTOKEN).
      const text = extracted.text
        .replace(/(?<=[A-Za-z])-\s+(?=[A-Za-z])/g, "")
        .replace(/\s+/g, " ");

      expect(extracted.pages.length).toBeGreaterThan(1);
      expect(text).toContain("DESCRIPTIONSTARTTOKEN");
      expect(text).toContain("DESCRIPTIONENDTOKEN");
      expect(text).toContain("PDF-LAST");
    } finally {
      await parser.destroy();
    }
  });

  it("rejects an incomplete shared load instead of exporting partial data", async () => {
    loadBankReconciliationDataMock.mockRejectedValue(new Error("consulta incompleta"));

    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-20&format=csv"
    ));

    expect(response.status).toBe(500);
    expect(await response.text()).toMatch(/completa/i);
  });

  it("serves the shared summary and N/D in the actual CSV route", async () => {
    loadBankReconciliationDataMock.mockResolvedValue({
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [],
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    });

    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-20&format=csv"
    ));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toContain("attachment; filename=");
    expect(csv).toContain('"Fecha de corte","2026-05-20"');
    expect(csv).toContain('"Saldo en banco","N/D"');
    expect(csv).toContain('"Diferencia (banco − libros)","N/D"');
    expect(csv).toContain('"Resumen","Cuenta","Cuenta demo"');
    expect(csv).toContain('"Resumen","Moneda","DOP"');
  });

  it("serves an XLSX with summary and detail sheets from the same summary", async () => {
    loadBankReconciliationDataMock.mockResolvedValue({
      month: "2026-05",
      account: { id: "account-1", currency: "DOP", openingBalanceCents: 0 },
      transactions: [{
        id: "movement-1", date: "2026-05-20", createdAt: "2026-05-20T12:00:00Z",
        type: "income", amount: 12, recordStatus: "active", note: "Detalle XLSX"
      }],
      statementLines: [],
      bridgeMatches: [],
      reconciliation: null
    });

    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-20&format=xlsx"
    ));
    const workbook = XLSX.read(await response.arrayBuffer(), { type: "array" });
    const summarySheet = workbook.Sheets.Resumen;
    const detailSheet = workbook.Sheets.Movimientos;
    expect(summarySheet).toBeDefined();
    expect(detailSheet).toBeDefined();
    const summaryGrid = XLSX.utils.sheet_to_json(summarySheet!, { header: 1 }) as unknown[][];
    const details = XLSX.utils.sheet_to_json(detailSheet!, { header: 1 }) as unknown[][];

    expect(response.status).toBe(200);
    expect(workbook.SheetNames).toEqual(["Resumen", "Movimientos"]);
    expect(summaryGrid).toContainEqual(["Fecha de corte", "2026-05-20"]);
    expect(summaryGrid).toContainEqual(["Saldo en banco", "N/D"]);
    expect(summaryGrid).toContainEqual(["Saldo inicial", 0]);
    expect(summaryGrid).toContainEqual(["Saldo en libros", 12]);
    expect(summaryGrid).toContainEqual(["Diferencia (banco − libros)", "N/D"]);
    expect(details).toContainEqual(["Detalle del mes", "2026-05-20", "Detalle XLSX", "Ingreso", "sin vínculo", 12]);
    expect(summarySheet!["B5"]?.t).toBe("n");
    expect(summarySheet!["B6"]?.t).toBe("n");
    expect(summarySheet!["B7"]?.t).toBe("s");
    expect(summarySheet!["B7"]?.v).toBe("N/D");
    expect(detailSheet!["F2"]?.t).toBe("n");
    expect(detailSheet!["F2"]?.v).toBe(12);
  });

  it("rejects an invalid explicit cutoff at the route boundary", async () => {
    const response = await GET(new Request(
      "https://erp.example.test/api/accounting/bank-reconciliation/export?bank_account_id=account-1&month=2026-05&cutoff_date=2026-05-32&format=csv"
    ));

    expect(response.status).toBe(400);
    expect(loadBankReconciliationDataMock).not.toHaveBeenCalled();
  });
});
