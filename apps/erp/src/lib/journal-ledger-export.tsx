import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import * as XLSX from "xlsx";
import { csvRows } from "@/lib/csv";
import {
  entryTotals,
  fromCents,
  sourceTypeLabel
} from "@/lib/journal-ledger";
import type { GeneralLedgerAccountBlock, JournalEntryView } from "@/lib/journal-query";

export interface ExportDealerHeader {
  name: string;
  rnc?: string | null;
  currency: string;
}

const pdfStyles = StyleSheet.create({
  page: { padding: 30, paddingBottom: 42, fontFamily: "Helvetica", fontSize: 8, color: "#17212b" },
  header: { marginBottom: 12, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#475569" },
  eyebrow: { color: "#64748b", fontSize: 7, marginBottom: 3 },
  title: { fontSize: 15, fontWeight: 700, marginBottom: 2 },
  blockTitle: { fontSize: 10, fontWeight: 700, marginTop: 10, marginBottom: 4, backgroundColor: "#f1f5f9", padding: 4 },
  table: { width: "100%" },
  row: { minHeight: 16, flexDirection: "row", alignItems: "center", borderBottomWidth: 0.5, borderBottomColor: "#cbd5e1" },
  headerRow: { backgroundColor: "#e8eef3", fontWeight: 700 },
  totalRow: { backgroundColor: "#f8fafc", fontWeight: 700 },
  cDate: { width: "12%", padding: 3 },
  cEntry: { width: "10%", padding: 3 },
  cAccount: { width: "26%", padding: 3 },
  cDesc: { width: "28%", padding: 3 },
  cMoney: { width: "12%", padding: 3, textAlign: "right" },
  footer: { position: "absolute", right: 30, bottom: 18, color: "#64748b", fontSize: 7 }
});

function formatMoney(value: number, currency: string) {
  return new Intl.NumberFormat("es-DO", { style: "currency", currency }).format(value);
}

const FORMULA_PREFIX = /^[\t\r\n ]*[=+\-@]/;

export function buildJournalCsv(
  entries: JournalEntryView[],
  dealerHeader: ExportDealerHeader,
  periodLabel: string
): string {
  const rows: Array<Array<string | number>> = [
    [dealerHeader.name],
    ...(dealerHeader.rnc ? [[`RNC: ${dealerHeader.rnc}`]] : []),
    [`Libro diario (${dealerHeader.currency})`],
    [`Período: ${periodLabel}`],
    [`Emitido: ${new Date().toISOString().slice(0, 10)}`],
    ["Asiento", "Fecha", "Estado", "Origen", "Descripción", "Cuenta", "Detalle", "Débito", "Crédito"]
  ];
  for (const entry of entries) {
    for (const line of entry.lines) {
      rows.push([
        `#${entry.entryNo}`,
        entry.entryDate,
        entry.status === "reversed" ? "Reversado" : "Contabilizado",
        sourceTypeLabel(entry.sourceType),
        entry.description,
        `${line.accountCode ?? ""} ${line.accountName ?? ""}`.trim(),
        line.memo ?? "",
        fromCents(line.debitCents),
        fromCents(line.creditCents)
      ]);
    }
  }
  return csvRows(rows, FORMULA_PREFIX);
}

export function buildJournalXlsx(
  entries: JournalEntryView[],
  dealerHeader: ExportDealerHeader,
  periodLabel: string
): XLSX.WorkBook {
  const rows: Array<Array<string | number>> = [
    [dealerHeader.name],
    ...(dealerHeader.rnc ? [[`RNC: ${dealerHeader.rnc}`]] : []),
    [`Libro diario (${dealerHeader.currency})`],
    [`Período: ${periodLabel}`],
    [`Emitido: ${new Date().toLocaleString("es-DO")}`],
    ["Asiento", "Fecha", "Estado", "Origen", "Descripción", "Código", "Cuenta", "Detalle", "Débito", "Crédito"]
  ];
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  for (const entry of entries) {
    const totals = entryTotals(entry.lines);
    totalDebitCents += totals.debitCents;
    totalCreditCents += totals.creditCents;
    for (const line of entry.lines) {
      rows.push([
        `#${entry.entryNo}`,
        entry.entryDate,
        entry.status === "reversed" ? "Reversado" : "Contabilizado",
        sourceTypeLabel(entry.sourceType),
        entry.description,
        line.accountCode ?? "",
        line.accountName ?? "",
        line.memo ?? "",
        fromCents(line.debitCents),
        fromCents(line.creditCents)
      ]);
    }
  }
  rows.push(["Totales", "", "", "", "", "", "", "", fromCents(totalDebitCents), fromCents(totalCreditCents)]);
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 10 }, { wch: 12 }, { wch: 14 }, { wch: 22 }, { wch: 32 }, { wch: 12 }, { wch: 28 }, { wch: 24 }, { wch: 16 }, { wch: 16 }];
  const ref = sheet["!ref"];
  if (ref) {
    const range = XLSX.utils.decode_range(ref);
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (const c of [8, 9]) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.t === "n") cell.z = "#,##0.00";
      }
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Libro diario");
  return workbook;
}

export function JournalExportPdf({
  entries,
  dealerHeader,
  periodLabel
}: {
  entries: JournalEntryView[];
  dealerHeader: ExportDealerHeader;
  periodLabel: string;
}) {
  const emittedAt = new Date().toLocaleString("es-DO");
  return (
    <Document title="Libro diario">
      <Page size="A4" wrap style={pdfStyles.page}>
        <View style={pdfStyles.header} fixed>
          <Text style={pdfStyles.eyebrow}>
            {dealerHeader.name}{dealerHeader.rnc ? ` · RNC: ${dealerHeader.rnc}` : ""} · MONEDA: {dealerHeader.currency}
          </Text>
          <Text style={pdfStyles.title}>Libro diario</Text>
          <Text style={pdfStyles.eyebrow}>Período: {periodLabel}</Text>
        </View>
        <View style={pdfStyles.table}>
          <View style={[pdfStyles.row, pdfStyles.headerRow]} fixed>
            <Text style={pdfStyles.cEntry}>Asiento</Text>
            <Text style={pdfStyles.cDate}>Fecha</Text>
            <Text style={pdfStyles.cAccount}>Cuenta</Text>
            <Text style={pdfStyles.cDesc}>Descripción</Text>
            <Text style={pdfStyles.cMoney}>Débito</Text>
            <Text style={pdfStyles.cMoney}>Crédito</Text>
          </View>
          {entries.flatMap((entry) =>
            entry.lines.map((line) => (
              <View key={line.id} style={pdfStyles.row}>
                <Text style={pdfStyles.cEntry}>#{entry.entryNo}</Text>
                <Text style={pdfStyles.cDate}>{entry.entryDate}</Text>
                <Text style={pdfStyles.cAccount}>{`${line.accountCode ?? ""} ${line.accountName ?? ""}`.trim()}</Text>
                <Text style={pdfStyles.cDesc}>{line.memo ? `${entry.description} · ${line.memo}` : entry.description}</Text>
                <Text style={pdfStyles.cMoney}>{formatMoney(fromCents(line.debitCents), dealerHeader.currency)}</Text>
                <Text style={pdfStyles.cMoney}>{formatMoney(fromCents(line.creditCents), dealerHeader.currency)}</Text>
              </View>
            ))
          )}
        </View>
        <Text fixed style={pdfStyles.footer} render={({ pageNumber, totalPages }) => `Emitido ${emittedAt} · Página ${pageNumber} de ${totalPages}`} />
      </Page>
    </Document>
  );
}

export function buildLedgerCsv(
  blocks: GeneralLedgerAccountBlock[],
  dealerHeader: ExportDealerHeader,
  periodLabel: string
): string {
  const rows: Array<Array<string | number>> = [
    [dealerHeader.name],
    ...(dealerHeader.rnc ? [[`RNC: ${dealerHeader.rnc}`]] : []),
    [`Libro mayor (${dealerHeader.currency})`],
    [`Período: ${periodLabel}`],
    [`Emitido: ${new Date().toISOString().slice(0, 10)}`],
    ["Código", "Cuenta", "Fecha", "Descripción", "Débito", "Crédito", "Saldo"]
  ];
  for (const block of blocks) {
    rows.push([block.account.code, block.account.name, "", "Saldo inicial", "", "", fromCents(block.ledger.openingCents)]);
    for (const row of block.ledger.rows) {
      rows.push([
        block.account.code,
        block.account.name,
        row.entryDate,
        row.description,
        fromCents(row.debitCents),
        fromCents(row.creditCents),
        fromCents(row.balanceCents)
      ]);
    }
    rows.push([
      block.account.code,
      block.account.name,
      "",
      "Saldo final",
      fromCents(block.ledger.totalDebitCents),
      fromCents(block.ledger.totalCreditCents),
      fromCents(block.ledger.closingCents)
    ]);
  }
  return csvRows(rows, FORMULA_PREFIX);
}

export function buildLedgerXlsx(
  blocks: GeneralLedgerAccountBlock[],
  dealerHeader: ExportDealerHeader,
  periodLabel: string
): XLSX.WorkBook {
  const rows: Array<Array<string | number>> = [
    [dealerHeader.name],
    ...(dealerHeader.rnc ? [[`RNC: ${dealerHeader.rnc}`]] : []),
    [`Libro mayor (${dealerHeader.currency})`],
    [`Período: ${periodLabel}`],
    [`Emitido: ${new Date().toLocaleString("es-DO")}`],
    ["Código", "Cuenta", "Fecha", "Descripción", "Débito", "Crédito", "Saldo"]
  ];
  for (const block of blocks) {
    rows.push([block.account.code, block.account.name, "", "Saldo inicial", 0, 0, fromCents(block.ledger.openingCents)]);
    for (const row of block.ledger.rows) {
      rows.push([
        block.account.code,
        block.account.name,
        row.entryDate,
        row.description,
        fromCents(row.debitCents),
        fromCents(row.creditCents),
        fromCents(row.balanceCents)
      ]);
    }
    rows.push([
      block.account.code,
      block.account.name,
      "",
      "Saldo final",
      fromCents(block.ledger.totalDebitCents),
      fromCents(block.ledger.totalCreditCents),
      fromCents(block.ledger.closingCents)
    ]);
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 12 }, { wch: 28 }, { wch: 12 }, { wch: 36 }, { wch: 16 }, { wch: 16 }, { wch: 16 }];
  const ref = sheet["!ref"];
  if (ref) {
    const range = XLSX.utils.decode_range(ref);
    for (let r = range.s.r; r <= range.e.r; r++) {
      for (const c of [4, 5, 6]) {
        const cell = sheet[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.t === "n") cell.z = "#,##0.00";
      }
    }
  }
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Libro mayor");
  return workbook;
}

export function LedgerExportPdf({
  blocks,
  dealerHeader,
  periodLabel
}: {
  blocks: GeneralLedgerAccountBlock[];
  dealerHeader: ExportDealerHeader;
  periodLabel: string;
}) {
  const emittedAt = new Date().toLocaleString("es-DO");
  return (
    <Document title="Libro mayor">
      <Page size="A4" wrap style={pdfStyles.page}>
        <View style={pdfStyles.header} fixed>
          <Text style={pdfStyles.eyebrow}>
            {dealerHeader.name}{dealerHeader.rnc ? ` · RNC: ${dealerHeader.rnc}` : ""} · MONEDA: {dealerHeader.currency}
          </Text>
          <Text style={pdfStyles.title}>Libro mayor</Text>
          <Text style={pdfStyles.eyebrow}>Período: {periodLabel}</Text>
        </View>
        {blocks.map((block) => (
          <View key={block.account.id}>
            <Text style={pdfStyles.blockTitle}>
              {block.account.code} · {block.account.name} (Inicial: {formatMoney(fromCents(block.ledger.openingCents), dealerHeader.currency)} · Final: {formatMoney(fromCents(block.ledger.closingCents), dealerHeader.currency)})
            </Text>
            <View style={pdfStyles.table}>
              <View style={[pdfStyles.row, pdfStyles.headerRow]}>
                <Text style={pdfStyles.cDate}>Fecha</Text>
                <Text style={{ width: "52%", padding: 3 }}>Descripción</Text>
                <Text style={pdfStyles.cMoney}>Débito</Text>
                <Text style={pdfStyles.cMoney}>Crédito</Text>
                <Text style={pdfStyles.cMoney}>Saldo</Text>
              </View>
              {block.ledger.rows.map((row) => (
                <View key={row.lineId} style={pdfStyles.row}>
                  <Text style={pdfStyles.cDate}>{row.entryDate}</Text>
                  <Text style={{ width: "52%", padding: 3 }}>{row.description}</Text>
                  <Text style={pdfStyles.cMoney}>{formatMoney(fromCents(row.debitCents), dealerHeader.currency)}</Text>
                  <Text style={pdfStyles.cMoney}>{formatMoney(fromCents(row.creditCents), dealerHeader.currency)}</Text>
                  <Text style={pdfStyles.cMoney}>{formatMoney(fromCents(row.balanceCents), dealerHeader.currency)}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
        <Text fixed style={pdfStyles.footer} render={({ pageNumber, totalPages }) => `Emitido ${emittedAt} · Página ${pageNumber} de ${totalPages}`} />
      </Page>
    </Document>
  );
}
