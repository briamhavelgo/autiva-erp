import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canViewModule } from "@/lib/permissions";
import { buildAccountingCashFlowStatement, parseAccountingStatement, toAccountingStatementsCsv } from "@/lib/accounting-reports";
import { AccountingStatementsPdf } from "@/lib/accounting-report-pdf";
import { fetchAccountingReportData } from "@/lib/accounting-report-query";

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);

  const [{ data: profile }, { data: cashBankRules }, report] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency")
      .eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("accounting_posting_rules").select("account_id")
      .eq("dealer_id", dealerId).in("role", ["cash", "bank"]),
    fetchAccountingReportData(supabase, dealerId, {
      from: url.searchParams.get("from") ?? undefined,
      to: url.searchParams.get("to") ?? undefined,
      sourceType: url.searchParams.get("source_type") ?? undefined,
      accountId: url.searchParams.get("account_id") ?? undefined
    })
  ]);
  const currency = profile?.base_currency ?? "DOP";
  const statement = parseAccountingStatement(url.searchParams.get("statement"));
  const cashFlow = buildAccountingCashFlowStatement(
    report.lines,
    report.entries,
    new Set((cashBankRules ?? []).map((rule) => rule.account_id))
  );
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
    cashFlow
  });

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="estados-financieros.csv"',
      "Cache-Control": "private, no-store"
    }
  });
}
