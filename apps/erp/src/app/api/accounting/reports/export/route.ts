import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canViewModule } from "@/lib/permissions";
import { toTrialBalanceCsv } from "@/lib/accounting-reports";
import { fetchAccountingReportData } from "@/lib/accounting-report-query";

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);

  const report = await fetchAccountingReportData(supabase, dealerId, {
    from: url.searchParams.get("from") ?? undefined,
    to: url.searchParams.get("to") ?? undefined,
    sourceType: url.searchParams.get("source_type") ?? undefined,
    accountId: url.searchParams.get("account_id") ?? undefined
  });
  const csv = toTrialBalanceCsv(report.trial.rows.map((row) => ({
    accountId: row.accountId,
    debit: Number(row.debitCents) / 100,
    credit: Number(row.creditCents) / 100,
    balance: Number(row.balanceCents) / 100
  })), report.accounts);

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="balance-comprobacion.csv"`,
      "Cache-Control": "private, no-store"
    }
  });
}
