import { renderToBuffer } from "@react-pdf/renderer";
import { getPermissions } from "@/lib/user-permissions";
import * as XLSX from "xlsx";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { buildAccountingCashFlowStatement, parseAccountingStatement, toAccountingStatementsCsv } from "@/lib/accounting-reports";
import { AccountingStatementsPdf } from "@/lib/accounting-report-pdf";
import { fetchAccountingReportData, fetchCashAccountIds } from "@/lib/accounting-report-query";
import { buildAccountingReportXlsx } from "@/lib/accounting-report-xlsx";

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);

  const cashAccountIds = await fetchCashAccountIds(supabase, dealerId);
  const [{ data: profile }, report] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency")
      .eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    fetchAccountingReportData(supabase, dealerId, {
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      sourceType: url.searchParams.get("source_type") ?? undefined,
      accountId: url.searchParams.get("account_id") ?? undefined,
      structure: url.searchParams.get("structure"),
      compareFrom: url.searchParams.get("compare_from") ?? undefined,
      compareTo: url.searchParams.get("compare_to") ?? undefined,
      cashAccountIds
    })
  ]);
  const currency = profile?.base_currency ?? "DOP";
  const statement = parseAccountingStatement(url.searchParams.get("statement"));
  const cashFlow = buildAccountingCashFlowStatement(report.lines, report.entries, cashAccountIds, report.accounts);
  if (url.searchParams.get("format") === "xlsx") {
    const workbook = buildAccountingReportXlsx(report, currency, {
      statement,
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      cashFlow
    });
    const file = XLSX.write(workbook, { bookType: "xlsx", type: "array" });
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="estados-financieros.xlsx"',
        "Cache-Control": "private, no-store"
      }
    });
  }
  if (url.searchParams.get("format") === "pdf") {
    const pdf = await renderToBuffer(<AccountingStatementsPdf
      report={report}
      currency={currency}
      statement={statement}
      cashFlow={cashFlow}
      from={url.searchParams.get("from") ?? undefined}
      to={url.searchParams.get("to") ?? undefined}
    />);
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="estados-financieros.pdf"',
        "Cache-Control": "private, no-store"
      }
    });
  }
  const csv = toAccountingStatementsCsv(report, currency, {
    statement,
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    cashFlow,
    structure: url.searchParams.get("structure")
  });

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="estados-financieros.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
