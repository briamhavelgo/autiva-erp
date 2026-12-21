import React from "react";
import { getPermissions } from "@/lib/user-permissions";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { buildBankReconciliationExportData, toBankReconciliationCsv } from "@/lib/bank-reconciliation-export";
import { loadBankReconciliationData } from "@/lib/bank-reconciliation-data";
import { buildBankReconciliationSummary } from "@/lib/bank-reconciliation-summary";
import { fmtMoney } from "@/lib/format";

const styles = StyleSheet.create({
  page: { padding: 28, fontSize: 9, fontFamily: "Helvetica" },
  title: { fontSize: 13, fontWeight: "bold", marginBottom: 4 },
  subtitle: { fontSize: 9, color: "#444", marginBottom: 10 },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", marginBottom: 12, borderWidth: 1, borderColor: "#ccc", padding: 8 },
  summaryBox: { width: "32%", marginBottom: 7 },
  label: { fontSize: 7, color: "#666", textTransform: "uppercase" },
  val: { fontSize: 10, fontWeight: "bold", marginTop: 2 },
  sectionTitle: { fontSize: 10, fontWeight: "bold", marginTop: 10, marginBottom: 4 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#ddd", paddingVertical: 3 },
  headerRow: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#333", paddingVertical: 4, fontWeight: "bold", backgroundColor: "#f5f5f5" },
  colDate: { width: "14%" },
  colDesc: { width: "44%", paddingRight: 4 },
  colType: { width: "14%" },
  colStatus: { width: "14%" },
  colAmt: { width: "14%", textAlign: "right" },
  sigRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 28 },
  sigBox: { width: "42%", borderTopWidth: 1, borderTopColor: "#333", paddingTop: 4, textAlign: "center", fontSize: 8 }
});

const privateHeaders = { "Cache-Control": "private, no-store" };
const monetarySummaryLabels = new Set([
  "Saldo inicial",
  "Saldo en libros",
  "Saldo en banco",
  "Diferencia (banco − libros)",
  "Neto conciliado",
  "Tránsito del mes"
]);

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) {
    return new Response("No autorizado", { status: 403, headers: privateHeaders });
  }

  const dealerId = session.profile.dealer_id!;
  const url = new URL(request.url);
  const bankAccountId = url.searchParams.get("bank_account_id") ?? "";
  const month = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
  const cutoffDate = url.searchParams.get("cutoff_date");
  const format = (url.searchParams.get("format") ?? "pdf").toLowerCase();
  if (!bankAccountId) return new Response("Cuenta bancaria requerida", { status: 400, headers: privateHeaders });
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return new Response("Mes inválido", { status: 400, headers: privateHeaders });
  }

  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0))
    .toISOString().slice(0, 10);
  const cutoff = cutoffDate ?? monthEnd;
  const parsedCutoff = new Date(`${cutoff}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoff)
    || Number.isNaN(parsedCutoff.getTime())
    || parsedCutoff.toISOString().slice(0, 10) !== cutoff
    || cutoff.slice(0, 7) !== month) {
    return new Response("Fecha de corte inválida para el mes", { status: 400, headers: privateHeaders });
  }
  let input;
  let summary;
  try {
    input = await loadBankReconciliationData({ dealerId, bankAccountId, month });
    summary = buildBankReconciliationSummary(input, cutoff);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo cargar la conciliación";
    const status = message === "Cuenta bancaria no encontrada" ? 404
      : /fecha|mes/i.test(message) ? 400 : 500;
    return new Response(status === 500 ? "No se pudo cargar la conciliación completa" : message, {
      status,
      headers: privateHeaders
    });
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: account, error: accountError }, { data: dealer, error: dealerError }] = await Promise.all([
    supabase.from("bank_accounts").select("name").eq("dealer_id", dealerId).eq("id", bankAccountId).maybeSingle(),
    supabase.from("dealers").select("name, legal_name").eq("id", dealerId).maybeSingle()
  ]);
  if (accountError || dealerError) {
    return new Response("No se pudo cargar la conciliación completa", { status: 500, headers: privateHeaders });
  }
  if (!account) return new Response("Cuenta bancaria no encontrada", { status: 404, headers: privateHeaders });

  const data = buildBankReconciliationExportData(summary);
  const dealerName = dealer?.legal_name || dealer?.name || "Concesionario";
  const accountName = account.name;
  const currency = summary.account.currency;
  const filenameBase = `conciliacion-${accountName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${month}`;
  const attachment = (extension: string) => ({
    ...privateHeaders,
    "Content-Disposition": `attachment; filename="${filenameBase}.${extension}"`
  });

  if (format === "csv") {
    return new Response(toBankReconciliationCsv(data, { accountName, currency }), {
      headers: { ...attachment("csv"), "Content-Type": "text/csv; charset=utf-8" }
    });
  }

  if (format === "xlsx") {
    const summarySheet = XLSX.utils.aoa_to_sheet([
      ["Conciliación Bancaria", dealerName],
      ["Cuenta", `${accountName} (${currency})`],
      ...data.summaryRows.map(([label, value]) => [
        label,
        monetarySummaryLabels.has(label) && value !== "N/D" ? Number(value) : value
      ])
    ]);
    const detailSheet = XLSX.utils.json_to_sheet(data.detailRows.map(({ section, date, description, type, status, amount }) => ({
      Sección: section,
      Fecha: date,
      Descripcion: description,
      Tipo: type,
      Estado: status,
      Monto: amount
    })));
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, summarySheet, "Resumen");
    XLSX.utils.book_append_sheet(workbook, detailSheet, "Movimientos");
    const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buffer), {
      headers: {
        ...attachment("xlsx"),
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      }
    });
  }

  const pdfBuffer = await renderToBuffer(
    <Document>
      <Page size="A4" style={styles.page} wrap>
        <Text style={styles.title}>Reporte de Conciliación Bancaria — {dealerName}</Text>
        <Text style={styles.subtitle}>
          Cuenta: {accountName} ({currency}) · Período: {month} · Corte: {summary.cutoffDate}
        </Text>
        <View style={styles.summaryGrid}>
          {data.summaryRows.map(([label, value]) => (
            <View key={label} style={styles.summaryBox}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.val}>
                {label.includes("Saldo") || label.includes("Diferencia") || label.includes("Neto")
                  || label.includes("Tránsito del mes")
                  ? value === "N/D" ? "N/D" : fmtMoney(Number(value), currency)
                  : value}
              </Text>
            </View>
          ))}
        </View>
        {[
          { title: "Detalle del mes", rows: data.detailRows.filter((row) => row.section === "Detalle del mes") },
          { title: "Tránsito anterior (estado vigente)", rows: data.detailRows.filter((row) => row.section !== "Detalle del mes") }
        ].filter((group) => group.rows.length > 0).map((group) => (
          <React.Fragment key={group.title}>
            <Text style={styles.sectionTitle}>{group.title} ({group.rows.length})</Text>
            <View style={styles.headerRow} fixed>
              <Text style={styles.colDate}>Fecha</Text>
              <Text style={styles.colDesc}>Descripción</Text>
              <Text style={styles.colType}>Tipo</Text>
              <Text style={styles.colStatus}>Estado</Text>
              <Text style={styles.colAmt}>Monto</Text>
            </View>
            {group.rows.map((row, index) => (
              <View key={`${row.section}-${row.date}-${index}`} style={styles.row}>
                <Text style={styles.colDate}>{row.date}</Text>
                <Text style={styles.colDesc}>{row.description}</Text>
                <Text style={styles.colType}>{row.type}</Text>
                <Text style={styles.colStatus}>{row.status}</Text>
                <Text style={styles.colAmt}>{fmtMoney(row.amount, currency)}</Text>
              </View>
            ))}
          </React.Fragment>
        ))}
        <View style={styles.sigRow}>
          <Text style={styles.sigBox}>Preparado por</Text>
          <Text style={styles.sigBox}>Revisado / Aprobado por</Text>
        </View>
      </Page>
    </Document>
  );

  return new Response(new Uint8Array(pdfBuffer), {
    headers: { ...attachment("pdf"), "Content-Type": "application/pdf" }
  });
}
