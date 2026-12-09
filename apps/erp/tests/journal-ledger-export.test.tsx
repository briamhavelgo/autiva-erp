import { renderToBuffer } from "@react-pdf/renderer";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { buildLedger } from "@/lib/journal-ledger";
import {
  buildJournalCsv,
  buildJournalXlsx,
  buildLedgerCsv,
  buildLedgerXlsx,
  JournalExportPdf,
  LedgerExportPdf
} from "@/lib/journal-ledger-export";

const dealerHeader = { name: "Auto Dealer RD SRL", rnc: "130123456", currency: "DOP" };

describe("journal and ledger exports", () => {
  it("genera CSV, XLSX y PDF para el libro diario con encabezado del dealer", async () => {
    const entries = [
      {
        id: "e1",
        entryNo: 10,
        entryDate: "2026-12-01",
        description: "Venta vehículo",
        status: "posted",
        sourceType: "invoice_revenue",
        sourceId: "s1",
        lines: [
          {
            id: "l1",
            accountId: "a1",
            debitCents: 100000,
            creditCents: 0,
            originalDebitCents: 100000,
            originalCreditCents: 0,
            currency: "DOP",
            memo: null,
            accountCode: "1101",
            accountName: "Banco"
          },
          {
            id: "l2",
            accountId: "a2",
            debitCents: 0,
            creditCents: 100000,
            originalDebitCents: 0,
            originalCreditCents: 100000,
            currency: "DOP",
            memo: null,
            accountCode: "4101",
            accountName: "Ventas"
          }
        ]
      }
    ];
    const csv = buildJournalCsv(entries, dealerHeader, "2026-12-01 – 2026-12-31");
    expect(csv).toContain("Auto Dealer RD SRL");
    expect(csv).toContain("RNC: 130123456");
    expect(csv).toContain("#10");

    const wb = buildJournalXlsx(entries, dealerHeader, "2026-12-01 – 2026-12-31");
    expect(wb.SheetNames).toEqual(["Libro diario"]);
    expect(XLSX.write(wb, { bookType: "xlsx", type: "array" }).byteLength).toBeGreaterThan(100);

    const pdf = await renderToBuffer(<JournalExportPdf entries={entries} dealerHeader={dealerHeader} periodLabel="2026-12-01 – 2026-12-31" />);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("genera CSV, XLSX y PDF para el libro mayor general", async () => {
    const ledger = buildLedger("asset", 50000, [
      { lineId: "l1", entryId: "e1", entryDate: "2026-12-02", description: "Depósito", debitCents: 25000, creditCents: 0 }
    ]);
    const blocks = [{
      account: { id: "a1", code: "1101", name: "Banco", type: "asset" },
      ledger,
      sourceByLine: new Map()
    }];
    const csv = buildLedgerCsv(blocks, dealerHeader, "2026-12-01 – 2026-12-31");
    expect(csv).toContain("Saldo inicial");
    expect(csv).toContain("750");

    const wb = buildLedgerXlsx(blocks, dealerHeader, "2026-12-01 – 2026-12-31");
    expect(wb.SheetNames).toEqual(["Libro mayor"]);

    const pdf = await renderToBuffer(<LedgerExportPdf blocks={blocks} dealerHeader={dealerHeader} periodLabel="2026-12-01 – 2026-12-31" />);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
