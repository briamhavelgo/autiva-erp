import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { BANK_DOCUMENT_KIND_LABELS, BANK_DOCUMENT_STATUS_LABELS, nextCheckNumber, type BankDocumentKind, type BankDocumentStatus } from "@/lib/bank-documents";
import {
  BANK_DOCUMENTS_LIMIT_MESSAGE,
  isBankDocumentsLimitError,
  isIsoDate,
  loadBankDocuments,
  loadUsedCheckNumbers
} from "@/lib/bank-documents-server";
import { summarizeOpenPayablesBySupplier } from "@/lib/supplier-open-payables";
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

  const documentsPromise = loadBankDocuments(supabase, dealerId, { bankAccountId: account, kind, status, from, to })
    .then((result) => ({ result, limitExceeded: false }))
    .catch((error: unknown) => {
      if (isBankDocumentsLimitError(error)) return { result: null, limitExceeded: true };
      throw error;
    });
  const [{ result: documents, limitExceeded }, usedNumbers, { data: accounts }, { data: concepts }, { data: accountingAccounts }, { data: suppliers }, { data: openPayables }, { data: settlementTotals }] = await Promise.all([
    documentsPromise,
    loadUsedCheckNumbers(supabase, dealerId),
    supabase.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("transaction_concepts").select("id, name, scope, direction, account_id").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).eq("is_active", true).eq("is_postable", true).order("code"),
    supabase.from("suppliers").select("id, name").eq("dealer_id", dealerId).eq("is_active", true).order("name"),
    supabase.from("payables").select("id, supplier_id, amount, currency").eq("dealer_id", dealerId).eq("status", "open").order("created_at", { ascending: false }).limit(1000),
    supabase.rpc("get_payable_settlement_totals")
  ]);
  const supplierPayables = summarizeOpenPayablesBySupplier(
    suppliers ?? [],
    openPayables ?? [],
    new Map((settlementTotals ?? []).map((settlement) => [settlement.payable_id, Number(settlement.settled_amount)]))
  );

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
        description="Registro de los cheques y transferencias emitidos desde tus cuentas bancarias. Cada uno es un egreso en Finanzas; su asiento contable puede quedar pendiente."
        backHref="/finance"
        backLabel="Volver a Finanzas"
      />
      {limitExceeded ? <p role="alert" className="mb-4 text-sm text-destructive">{BANK_DOCUMENTS_LIMIT_MESSAGE}</p> : null}
      <DocumentsClient
        role={session.profile.role}
        rows={documents?.rows ?? []}
        truncated={documents?.truncated ?? false}
        accounts={accounts ?? []}
        nextNumbers={nextNumbers}
        concepts={(concepts ?? []) as never}
        accountingAccounts={accountingAccounts ?? []}
        today={new Date().toISOString().slice(0, 10)}
        suppliers={supplierPayables}
        filters={{ account: account ?? "", kind: kind ?? "", status: status ?? "", from: from ?? "", to: to ?? "" }}
        exportHref={`/api/finance/documents/export${exportQuery ? `?${exportQuery}` : ""}`}
      />
    </div>
  );
}
