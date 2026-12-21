import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { getPermissions } from "@/lib/user-permissions";
import { BankChargesClient } from "./charges-client";

export default async function BankChargesPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; account?: string; type?: string }>;
}) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();

  const params = await searchParams;
  const dealerId = session.profile.dealer_id!;
  const canEdit = permissions.has("finance.transactions");
  const month = /^\d{4}-\d{2}$/.test(params.month ?? "")
    ? params.month!
    : new Date().toISOString().slice(0, 7);
  const accountId = params.account ?? "all";
  const chargeType = params.type ?? "all";

  const startDate = `${month}-01`;
  const [y, m] = month.split("-").map(Number);
  const endDate = new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10);

  const supabase = await createSupabaseServerClient();

  let query = supabase
    .from("transactions")
    .select(
      "id, date, amount, currency, bank_account_id, bank_charge_type, ncf, counterparty, note, record_status, linked_transaction_id"
    )
    .eq("dealer_id", dealerId)
    .eq("document_kind", "bank_charge")
    .gte("date", startDate)
    .lte("date", endDate)
    .order("date", { ascending: false })
    .order("created_at", { ascending: false });

  if (accountId !== "all") {
    query = query.eq("bank_account_id", accountId);
  }
  if (chargeType !== "all") {
    query = query.eq("bank_charge_type", chargeType);
  }

  const [
    { data: charges },
    { data: bankAccounts },
    { data: accountingAccounts },
    { data: typeAccountsRows },
  ] = await Promise.all([
    query,
    supabase
      .from("bank_accounts")
      .select("id, name, currency")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code"),
    supabase
      .from("bank_charge_type_accounts")
      .select("charge_type, accounting_account_id")
      .eq("dealer_id", dealerId),
  ]);

  const linkedIds = [
    ...new Set((charges ?? []).flatMap((c) => (c.linked_transaction_id ? [c.linked_transaction_id] : []))),
  ];
  const { data: linkedRows } =
    linkedIds.length > 0
      ? await supabase
          .from("transactions")
          .select("id, document_kind, document_number")
          .eq("dealer_id", dealerId)
          .in("id", linkedIds)
      : { data: [] };

  const bankById = new Map((bankAccounts ?? []).map((b) => [b.id, b.name]));
  const linkedById = new Map((linkedRows ?? []).map((r) => [r.id, r]));
  const typeAccounts = Object.fromEntries(
    (typeAccountsRows ?? []).map((r) => [r.charge_type, r.accounting_account_id])
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link href="/finance">
            <ArrowLeft className="mr-1.5 h-4 w-4" />
            Finanzas
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href="/finance/documents">Cheques y transferencias</Link>
        </Button>
      </div>
      <PageHeader
        title="Cargos bancarios"
        description="Listado mensual por cuenta y tipo (impuesto 0.15 %, comisiones y otros cargos), con enlace al cheque o transferencia origen."
      />
      <BankChargesClient
        charges={(charges ?? []).map((c) => {
          const linked = c.linked_transaction_id ? linkedById.get(c.linked_transaction_id) : null;
          return {
            id: c.id,
            date: c.date,
            amount: Number(c.amount),
            currency: c.currency,
            bank_account_id: c.bank_account_id,
            bank_account_name: (c.bank_account_id ? bankById.get(c.bank_account_id) : null) ?? "Cuenta",
            bank_charge_type: c.bank_charge_type,
            ncf: c.ncf,
            counterparty: c.counterparty,
            note: c.note,
            record_status: c.record_status,
            linked_transaction_id: c.linked_transaction_id,
            linked_document_kind: linked?.document_kind ?? null,
            linked_document_number: linked?.document_number ?? null,
          };
        })}
        accounts={bankAccounts ?? []}
        accountingAccounts={accountingAccounts ?? []}
        typeAccounts={typeAccounts}
        filters={{ month, accountId, chargeType }}
        canEdit={canEdit}
      />
    </div>
  );
}
