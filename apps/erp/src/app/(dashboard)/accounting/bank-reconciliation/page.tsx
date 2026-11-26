import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { suggestBankMatches, type SupportedCurrency } from "@/lib/bank-reconciliation";
import { canViewModule } from "@/lib/permissions";
import { BankReconciliationClient } from "./bank-reconciliation-client";

export default async function BankReconciliationPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filters = await searchParams;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: accounts } = await supabase
    .from("bank_accounts")
    .select("id, name, currency")
    .eq("dealer_id", dealerId)
    .eq("is_active", true)
    .order("name");

  const accountList = accounts ?? [];
  const selectedAccountId = accountList.find((a) => a.id === filters.bank_account_id)?.id ?? accountList[0]?.id ?? "";

  const [{ data: imports }, { data: lines }, { data: transactions }] = selectedAccountId
    ? await Promise.all([
        supabase
          .from("bank_statement_imports")
          .select("id, file_name, currency, status, total_lines, imported_at, file_sha256")
          .eq("dealer_id", dealerId)
          .eq("bank_account_id", selectedAccountId)
          .order("imported_at", { ascending: false })
          .limit(20),
        supabase
          .from("bank_statement_lines")
          .select("id, posted_on, description, reference, debit_cents, credit_cents, currency, status, review_note")
          .eq("dealer_id", dealerId)
          .eq("bank_account_id", selectedAccountId)
          .neq("status", "reversed")
          .order("posted_on", { ascending: false })
          .limit(100),
        supabase
          .from("transactions")
          .select("id, bank_account_id, type, amount, currency, date, note, counterparty")
          .eq("dealer_id", dealerId)
          .eq("bank_account_id", selectedAccountId)
          .order("date", { ascending: false })
          .limit(200)
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];

  const suggestions = suggestBankMatches({
    dealerId,
    bankAccountId: selectedAccountId,
    lines: (lines ?? []).map((line) => ({
      id: line.id,
      postedOn: line.posted_on,
      debitCents: line.debit_cents,
      creditCents: line.credit_cents,
      currency: line.currency as SupportedCurrency,
      status: line.status
    })),
    transactions: (transactions ?? []).map((tx) => ({
      id: tx.id,
      dealerId,
      bankAccountId: tx.bank_account_id,
      type: tx.type === "income" ? "income" : "expense",
      amountCents: Math.round(Number(tx.amount) * 100),
      currency: tx.currency as SupportedCurrency,
      date: tx.date,
      note: tx.note,
      counterparty: tx.counterparty
    }))
  });
  const suggestionsByLineId = new Map(suggestions.map((s) => [s.lineId, s]));

  return (
    <div className="space-y-6">
      <PageHeader title="Conciliación bancaria" description="Importación idempotente de extractos CSV y conciliación asistida por cuenta bancaria" />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros y flujo de efectivo</Link></Button>
      </div>
      <BankReconciliationClient
        accounts={accountList}
        selectedAccountId={selectedAccountId}
        imports={(imports ?? []).map((imp) => ({
          id: imp.id,
          fileName: imp.file_name,
          currency: imp.currency,
          status: imp.status,
          totalLines: imp.total_lines,
          importedAt: imp.imported_at,
          fileSha256: imp.file_sha256
        }))}
        lines={(lines ?? []).map((line) => {
          const sug = suggestionsByLineId.get(line.id);
          return {
            id: line.id,
            postedOn: line.posted_on,
            description: line.description,
            reference: line.reference,
            debitCents: line.debit_cents,
            creditCents: line.credit_cents,
            currency: line.currency,
            status: line.status,
            reviewNote: line.review_note,
            suggestionStatus: sug?.status ?? "none",
            candidates: (sug?.candidates ?? []).map((c) => ({
              id: c.id,
              date: c.date,
              note: c.note,
              amountCents: c.amountCents
            }))
          };
        })}
      />
    </div>
  );
}
