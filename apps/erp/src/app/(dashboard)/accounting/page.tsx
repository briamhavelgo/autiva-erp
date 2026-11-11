import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { AccountingClient } from "./accounting-client";

export default async function AccountingPage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: accounts }, { data: periods }, { data: entries }] = await Promise.all([
    supabase.from("accounting_accounts").select("id, code, name, type, is_active, is_postable").eq("dealer_id", dealerId).order("code"),
    supabase.from("accounting_periods").select("id, name, starts_on, ends_on, status").eq("dealer_id", dealerId).order("starts_on", { ascending: false }),
    supabase.from("journal_entries").select("id, entry_no, entry_date, description, status, reversal_of").eq("dealer_id", dealerId).order("entry_no", { ascending: false }).limit(100)
  ]);

  const entryIds = (entries ?? []).map((entry) => entry.id);
  const { data: lines } = entryIds.length
    ? await supabase
      .from("journal_lines")
      .select("entry_id, debit, credit, currency, accounting_accounts!journal_lines_account_fkey(code, name)")
      .eq("dealer_id", dealerId)
      .in("entry_id", entryIds)
    : { data: [] };

  const linesByEntry = new Map<string, { debit: number; credit: number; currency: string; code: string; name: string }[]>();
  for (const line of lines ?? []) {
    const account = Array.isArray(line.accounting_accounts) ? line.accounting_accounts[0] : line.accounting_accounts;
    const list = linesByEntry.get(line.entry_id) ?? [];
    list.push({
      debit: Number(line.debit),
      credit: Number(line.credit),
      currency: line.currency,
      code: account?.code ?? "",
      name: account?.name ?? ""
    });
    linesByEntry.set(line.entry_id, list);
  }

  return (
    <div>
      <PageHeader title="Contabilidad" description="Catálogo de cuentas, períodos y asientos de doble partida" />
      <div className="mb-4">
        <Button asChild variant="outline" size="sm"><Link href="/accounting/catalog">Importar catálogo contable</Link></Button>
      </div>
      <AccountingClient
        accounts={(accounts ?? []).map((account) => ({
          id: account.id,
          code: account.code,
          name: account.name,
          type: account.type,
          is_active: account.is_active,
          is_postable: account.is_postable
        }))}
        periods={periods ?? []}
        entries={(entries ?? []).map((entry) => ({
          id: entry.id,
          entry_no: entry.entry_no,
          entry_date: entry.entry_date,
          description: entry.description,
          status: entry.status,
          reversal_of: entry.reversal_of,
          lines: linesByEntry.get(entry.id) ?? []
        }))}
      />
    </div>
  );
}
