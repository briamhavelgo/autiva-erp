import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { BANK_DOCUMENT_KIND_LABELS, BANK_DOCUMENT_STATUS_LABELS, nextCheckNumber, type BankDocumentKind, type BankDocumentStatus } from "@/lib/bank-documents";
import { isIsoDate, loadBankDocuments, loadUsedCheckNumbers } from "@/lib/bank-documents-server";
import { DocumentsClient } from "./documents-client";

function pick<T extends string>(value: string | undefined, allowed: Record<T, string>): T | null {
  return value && Object.prototype.hasOwnProperty.call(allowed, value) ? (value as T) : null;
}

export default async function BankDocumentsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const kind = pick<BankDocumentKind>(params.kind, BANK_DOCUMENT_KIND_LABELS);
  const status = pick<BankDocumentStatus>(params.status, BANK_DOCUMENT_STATUS_LABELS);
  const from = isIsoDate(params.from) ? params.from : null;
  const to = isIsoDate(params.to) ? params.to : null;
  const account = params.account && /^[0-9a-f-]{36}$/i.test(params.account) ? params.account : null;

  const [{ rows, truncated }, usedNumbers, { data: accounts }, { data: concepts }, { data: accountingAccounts }] = await Promise.all([
    loadBankDocuments(supabase, dealerId, { bankAccountId: account, kind, status, from, to }),
    loadUsedCheckNumbers(supabase, dealerId),
    supabase.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("transaction_concepts").select("id, name, scope, direction, account_id").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).eq("is_active", true).eq("is_postable", true).order("code")
  ]);

  const nextNumbers: Record<string, string> = {};
  for (const [accountId, numbers] of usedNumbers) nextNumbers[accountId] = nextCheckNumber(numbers);

  const exportParams = new URLSearchParams();
  if (account) exportParams.set("account", account);
  if (kind) exportParams.set("kind", kind);
  if (status) exportParams.set("status", status);
  if (from) exportParams.set("from", from);
  if (to) exportParams.set("to", to);
  const exportQuery = exportParams.toString();

  return (
    <div>
      <PageHeader
        title="Cheques y transferencias"
        description="Registro de los cheques y transferencias emitidos desde tus cuentas bancarias. Cada uno es un egreso en Finanzas y en el diario."
        backHref="/finance"
        backLabel="Volver a Finanzas"
      />
      <DocumentsClient
        role={session.profile.role}
        rows={rows}
        truncated={truncated}
        accounts={accounts ?? []}
        nextNumbers={nextNumbers}
        concepts={(concepts ?? []) as never}
        accountingAccounts={accountingAccounts ?? []}
        today={new Date().toISOString().slice(0, 10)}
        filters={{ account: account ?? "", kind: kind ?? "", status: status ?? "", from: from ?? "", to: to ?? "" }}
        exportHref={`/api/finance/documents/export${exportQuery ? `?${exportQuery}` : ""}`}
      />
    </div>
  );
}
