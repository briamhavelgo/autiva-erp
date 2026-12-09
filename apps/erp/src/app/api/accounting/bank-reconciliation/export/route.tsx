import React from "react";
import { Document, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canViewModule } from "@/lib/permissions";
import { readPaginatedRows, splitIntoChunks } from "@/lib/read-paginated-rows";
import { classifyBankReconciliation } from "@/lib/bank-reconciliation-classification";
import { fmtMoney } from "@/lib/format";

const MAX_ROWS = 100_000;

const styles = StyleSheet.create({
  page: { padding: 28, fontSize: 9, fontFamily: "Helvetica" },
  title: { fontSize: 13, fontWeight: "bold", marginBottom: 4 },
  subtitle: { fontSize: 9, color: "#444", marginBottom: 10 },
  summaryGrid: { flexDirection: "row", justifyContent: "space-between", marginBottom: 12, borderWidth: 1, borderColor: "#ccc", padding: 8 },
  summaryBox: { width: "24%" },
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

function csvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? "" : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);
  const bankAccountId = url.searchParams.get("bank_account_id") ?? "";
  const monthRaw = url.searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(monthRaw) ? monthRaw : new Date().toISOString().slice(0, 7);
  const format = (url.searchParams.get("format") ?? "pdf").toLowerCase();
  const from = `${month}-01`;
  const to = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

  if (!bankAccountId) return new Response("Cuenta bancaria requerida", { status: 400 });

  const [{ data: account }, { data: dealer }, { data: rec }] = await Promise.all([
    supabase.from("bank_accounts").select("id, name, currency, opening_balance_cents").eq("dealer_id", dealerId).eq("id", bankAccountId).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc").eq("id", dealerId).maybeSingle(),
    supabase.from("bank_reconciliations").select("status, cutoff_date, statement_balance_cents, book_balance_cents, reconciled_cents, in_transit_cents").eq("dealer_id", dealerId).eq("bank_account_id", bankAccountId).eq("period_month", month).maybeSingle()
  ]);
  if (!account) return new Response("Cuenta bancaria no encontrada", { status: 404 });

  const cutoff = rec?.cutoff_date ?? to;
  const [transactions, { data: latestLine }] = await Promise.all([
    readPaginatedRows(
      (start, end) => supabase
        .from("transactions")
        .select("id, date, type, amount, currency, note, counterparty, record_status")
        .eq("dealer_id", dealerId)
        .eq("bank_account_id", bankAccountId)
        .eq("record_status", "active")
        .lte("date", cutoff)
        .order("date")
        .order("created_at")
        .range(start, end),
      1000,
      MAX_ROWS
    ),
    supabase
      .from("bank_statement_lines")
      .select("balance_cents")
      .eq("dealer_id", dealerId)
      .eq("bank_account_id", bankAccountId)
      .gte("posted_on", from)
      .lte("posted_on", cutoff)
      .not("balance_cents", "is", null)
      .order("posted_on", { ascending: false })
      .order("line_no", { ascending: false })
      .limit(1)
      .maybeSingle()
  ]);

  const txIds = transactions.map((t) => t.id);
  const [lineMatches, bridgeMatches] = await Promise.all([
    Promise.all(splitIntoChunks(txIds, 200).map(async (chunk) => {
      const { data } = await supabase
        .from("bank_statement_lines")
        .select("matched_transaction_id, status")
        .eq("dealer_id", dealerId)
        .eq("status", "matched")
        .in("matched_transaction_id", chunk);
      return data ?? [];
    })),
    Promise.all(splitIntoChunks(txIds, 200).map(async (chunk) => {
      const { data } = await supabase
        .from("bank_statement_line_matches")
        .select("transaction_id")
        .eq("dealer_id", dealerId)
        .in("transaction_id", chunk);
      return data ?? [];
    }))
  ]);

  const matchedTxSet = new Set(bridgeMatches.flat().map((m) => m.transaction_id));
  const classifications = classifyBankReconciliation(txIds, lineMatches.flat(), matchedTxSet);

  let bookCents = Number(account.opening_balance_cents ?? 0);
  let reconciledCents = 0;
  let inTransitCents = 0;
  const rows = transactions.map((tx) => {
    const cents = Math.round(Number(tx.amount) * 100);
    const signed = tx.type === "income" ? cents : -cents;
    bookCents += signed;
    const status = classifications.get(tx.id) ?? "sin vínculo";
    if (status === "conciliada") reconciledCents += signed;
    else if (status === "sin vínculo") inTransitCents += signed;
    return {
      date: tx.date,
      description: [tx.counterparty, tx.note].filter(Boolean).join(" · ") || "Movimiento bancario",
      type: tx.type === "income" ? "Ingreso" : "Egreso",
      status,
      amount: (tx.type === "income" ? 1 : -1) * Number(tx.amount)
    };
  });

  const statementBalance = rec?.statement_balance_cents != null
    ? rec.statement_balance_cents / 100
    : latestLine?.balance_cents != null
      ? latestLine.balance_cents / 100
      : null;
  const bookBalance = bookCents / 100;
  const reconciledBalance = reconciledCents / 100;
  const inTransitBalance = inTransitCents / 100;
  const dealerName = dealer?.legal_name || dealer?.name || "Concesionario";
  const filenameBase = `conciliacion-${account.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${month}`;

  if (format === "csv") {
    const header = ["Fecha", "Descripción", "Tipo", "Estado", "Monto"].map(csvCell).join(",");
    const body = rows.map((r) => [r.date, r.description, r.type, r.status, r.amount.toFixed(2)].map(csvCell).join(","));
    const csv = `\uFEFF${[header, ...body].join("\r\n")}`;
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filenameBase}.csv"`,
        "Cache-Control": "private, no-store"
      }
    });
  }

  if (format === "xlsx") {
    const summarySheet = XLSX.utils.aoa_to_sheet([
      ["Conciliación Bancaria", dealerName],
      ["Cuenta", `${account.name} (${account.currency})`],
      ["Período", month],
      ["Fecha de corte", cutoff],
      ["Estado", rec?.status === "closed" ? "Cerrada" : "Abierta"],
      ["Saldo en libros", bookBalance],
      ["Saldo en banco", statementBalance ?? "N/D"],
      ["Neto conciliado", reconciledBalance],
      ["Partidas en tránsito", inTransitBalance]
    ]);
    const detailSheet = XLSX.utils.json_to_sheet(rows.map((r) => ({
      Fecha: r.date,
      Descripcion: r.description,
      Tipo: r.type,
      Estado: r.status,
      Monto: r.amount
    })));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, summarySheet, "Resumen");
    XLSX.utils.book_append_sheet(wb, detailSheet, "Movimientos");
    const buffer = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
        "Cache-Control": "private, no-store"
      }
    });
  }

  const pdfBuffer = await renderToBuffer(
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>Reporte de Conciliación Bancaria — {dealerName}</Text>
        <Text style={styles.subtitle}>
          Cuenta: {account.name} ({account.currency}) · Período: {month} · Corte: {cutoff} · Estado: {rec?.status === "closed" ? "Cerrada" : "Abierta"}
        </Text>
        <View style={styles.summaryGrid}>
          <View style={styles.summaryBox}>
            <Text style={styles.label}>Saldo en libros</Text>
            <Text style={styles.val}>{fmtMoney(bookBalance, account.currency)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.label}>Saldo en banco</Text>
            <Text style={styles.val}>{statementBalance !== null ? fmtMoney(statementBalance, account.currency) : "N/D"}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.label}>Monto conciliado</Text>
            <Text style={styles.val}>{fmtMoney(reconciledBalance, account.currency)}</Text>
          </View>
          <View style={styles.summaryBox}>
            <Text style={styles.label}>En tránsito</Text>
            <Text style={styles.val}>{fmtMoney(inTransitBalance, account.currency)}</Text>
          </View>
        </View>
        <Text style={styles.sectionTitle}>Detalle de movimientos al {cutoff} ({rows.length})</Text>
        <View style={styles.headerRow}>
          <Text style={styles.colDate}>Fecha</Text>
          <Text style={styles.colDesc}>Descripción</Text>
          <Text style={styles.colType}>Tipo</Text>
          <Text style={styles.colStatus}>Estado</Text>
          <Text style={styles.colAmt}>Monto</Text>
        </View>
        {rows.slice(0, 120).map((r, idx) => (
          <View key={idx} style={styles.row}>
            <Text style={styles.colDate}>{r.date}</Text>
            <Text style={styles.colDesc}>{r.description}</Text>
            <Text style={styles.colType}>{r.type}</Text>
            <Text style={styles.colStatus}>{r.status}</Text>
            <Text style={styles.colAmt}>{fmtMoney(r.amount, account.currency)}</Text>
          </View>
        ))}
        <View style={styles.sigRow}>
          <Text style={styles.sigBox}>Preparado por</Text>
          <Text style={styles.sigBox}>Revisado / Aprobado por</Text>
        </View>
      </Page>
    </Document>
  );

  return new Response(new Uint8Array(pdfBuffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filenameBase}.pdf"`,
      "Cache-Control": "private, no-store"
    }
  });
}
