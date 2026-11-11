import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canViewModule } from "@/lib/permissions";
import { toTrialBalanceCsv, type AccountingAccountMeta } from "@/lib/accounting-reports";
import { trialBalance } from "@/lib/accounting-reconciliation";

export async function GET(request: Request) {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const sourceType = url.searchParams.get("source_type");
  const accountId = url.searchParams.get("account_id");

  const { data: accounts } = await supabase
    .from("accounting_accounts")
    .select("id, code, name, type")
    .eq("dealer_id", dealerId)
    .order("code");

  let entryQuery = supabase
    .from("journal_entries")
    .select("id")
    .eq("dealer_id", dealerId)
    .in("status", ["posted", "reversed"])
    .limit(2000);
  if (from) entryQuery = entryQuery.gte("entry_date", from);
  if (to) entryQuery = entryQuery.lte("entry_date", to);
  if (sourceType) entryQuery = entryQuery.eq("source_type", sourceType);
  const { data: entries } = await entryQuery;
  const entryIds = (entries ?? []).map((entry) => entry.id);

  let lineQuery = supabase
    .from("journal_lines")
    .select("account_id, debit, credit")
    .eq("dealer_id", dealerId)
    .in("entry_id", entryIds.length ? entryIds : ["00000000-0000-0000-0000-000000000000"]);
  if (accountId) lineQuery = lineQuery.eq("account_id", accountId);
  const { data: lines } = await lineQuery;

  const accountList = (accounts ?? []) as AccountingAccountMeta[];
  const report = trialBalance((lines ?? []).map((line) => ({
    accountId: line.account_id,
    debit: String(line.debit),
    credit: String(line.credit)
  })));
  const csv = toTrialBalanceCsv(report.rows.map((row) => ({
    accountId: row.accountId,
    debit: Number(row.debitCents) / 100,
    credit: Number(row.creditCents) / 100,
    balance: Number(row.balanceCents) / 100
  })), accountList);

  return new Response("\uFEFF" + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="balance-comprobacion.csv"`,
      "Cache-Control": "private, no-store"
    }
  });
}
