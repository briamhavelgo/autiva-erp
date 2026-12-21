import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { PageHeader } from "@/components/page-header";
import { canApprovePayments, canConfigurePaymentPolicy } from "@/lib/permissions";
import { PaymentRequestsClient } from "./payment-requests-client";

export default async function PaymentRequestsPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();

  const dealerId = session.profile.dealer_id!;
  const canEdit = (permissions.has("finance.payment_requests") || permissions.has("finance.validate_payment_requests") || permissions.has("finance.execute_payment_requests"));
  const canApprove = canApprovePayments(session.profile.role);
  const canConfigurePolicy = canConfigurePaymentPolicy(session.profile.role);
  const supabase = await createSupabaseServerClient();

  const [
    { data: requests },
    { data: policy },
    { data: bankAccounts },
    { data: payables },
    { data: settlementTotals },
    { data: suppliers },
    { data: taxDocuments },
    { data: concepts },
    { data: accountingAccounts },
    { data: profiles }
  ] = await Promise.all([
    supabase
      .from("payment_requests")
      .select(
        "id, request_no, request_type, status, bank_account_id, currency, amount, exchange_rate, requested_payment_date, preferred_method, supplier_id, beneficiary_name, payable_id, supplier_tax_document_id, description, requested_by, requested_at, validated_by, validated_at, decided_by, decided_at, rejection_reason, cancelled_by, cancelled_at, cancel_reason, paid_by, paid_at, payment_date, payment_method, payment_reference, transaction_id"
      )
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("payment_approval_policies")
      .select("require_for_manual_bank_expenses, min_amount_threshold")
      .eq("dealer_id", dealerId)
      .maybeSingle(),
    supabase
      .from("bank_accounts")
      .select("id, name, currency")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("payables")
      .select("id, description, amount, currency, supplier_id, supplier_tax_document_id")
      .eq("dealer_id", dealerId)
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.rpc("get_payable_settlement_totals"),
    supabase
      .from("suppliers")
      .select("id, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("supplier_tax_documents")
      .select("id, supplier_id, ncf, currency, exchange_rate")
      .eq("dealer_id", dealerId)
      .eq("record_status", "active")
      .order("issue_date", { ascending: false })
      .limit(200),
    supabase
      .from("transaction_concepts")
      .select("id, name, scope, direction, account_id")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .in("scope", ["banco", "gasto"])
      .eq("direction", "salida")
      .order("name"),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code"),
    supabase
      .from("profiles")
      .select("id, full_name")
      .eq("dealer_id", dealerId)
  ]);

  const bankNameById = new Map((bankAccounts ?? []).map((b) => [b.id, b.name]));
  const profileNameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? "Usuario"]));
  const settledByPayable = new Map((settlementTotals ?? []).map((s) => [s.payable_id, Number(s.settled_amount)]));
  const reservedByPayable = new Map<string, number>();
  for (const r of requests ?? []) {
    if (r.payable_id && ["requested", "validated", "approved"].includes(r.status)) {
      reservedByPayable.set(r.payable_id, (reservedByPayable.get(r.payable_id) ?? 0) + Number(r.amount));
    }
  }

  const payableOptions = (payables ?? [])
    .map((p) => {
      const remaining = Math.max(
        Math.round((Number(p.amount) - (settledByPayable.get(p.id) ?? 0) - (reservedByPayable.get(p.id) ?? 0)) * 100) / 100,
        0
      );
      return {
        id: p.id,
        description: p.description ?? "Cuenta por pagar",
        currency: p.currency,
        remaining,
        supplierId: p.supplier_id,
        taxDocumentId: p.supplier_tax_document_id
      };
    })
    .filter((p) => p.remaining > 0);

  const selectedEntry =
    params.entry_type && params.entry_id
      ? [{ sourceType: params.entry_type, sourceId: params.entry_id }]
      : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Solicitudes de pago"
        description="Control previo de egresos bancarios: solicitar, validar, aprobar o rechazar, y pagar por transferencia o cheque"
        backHref="/finance"
        backLabel="Volver a Finanzas"
      />

      {selectedEntry.length > 0 ? (
        <JournalEntryPanel sources={selectedEntry} journalHref="/accounting?tab=journal" />
      ) : null}

      <PaymentRequestsClient
        canEdit={canEdit}
        canApprove={canApprove}
        canConfigurePolicy={canConfigurePolicy}
        currentUserId={session.profile.id}
        initialPayableId={params.payable_id ?? ""}
        policy={{
          requireForManualBankExpenses: Boolean(policy?.require_for_manual_bank_expenses),
          minAmountThreshold: Number(policy?.min_amount_threshold ?? 0)
        }}
        requests={(requests ?? []).map((r) => ({
          id: r.id,
          requestNo: r.request_no,
          requestType: r.request_type as "payable" | "cash_expense" | "advance",
          status: r.status as "requested" | "validated" | "approved" | "rejected" | "paid" | "cancelled",
          bankAccountId: r.bank_account_id,
          bankAccountName: bankNameById.get(r.bank_account_id) ?? "Banco",
          currency: r.currency,
          amount: Number(r.amount),
          exchangeRate: r.exchange_rate == null ? null : Number(r.exchange_rate),
          requestedPaymentDate: r.requested_payment_date,
          preferredMethod: r.preferred_method as "transfer" | "check",
          beneficiaryName: r.beneficiary_name,
          payableId: r.payable_id,
          description: r.description,
          requestedBy: r.requested_by,
          requestedByName: profileNameById.get(r.requested_by) ?? "Usuario",
          requestedAt: r.requested_at,
          validatedByName: r.validated_by ? profileNameById.get(r.validated_by) ?? null : null,
          decidedByName: r.decided_by ? profileNameById.get(r.decided_by) ?? null : null,
          decidedAt: r.decided_at,
          rejectionReason: r.rejection_reason,
          cancelReason: r.cancel_reason,
          paidByName: r.paid_by ? profileNameById.get(r.paid_by) ?? null : null,
          paymentDate: r.payment_date,
          paymentMethod: r.payment_method as "transfer" | "check" | null,
          paymentReference: r.payment_reference,
          transactionId: r.transaction_id
        }))}
        bankAccounts={(bankAccounts ?? []).map((b) => ({ id: b.id, name: b.name, currency: b.currency }))}
        payables={payableOptions}
        suppliers={(suppliers ?? []).map((s) => ({ id: s.id, name: s.name }))}
        taxDocuments={(taxDocuments ?? []).map((d) => ({
          id: d.id,
          supplierId: d.supplier_id ?? "",
          ncf: d.ncf,
          currency: d.currency,
          exchangeRate: Number(d.exchange_rate)
        }))}
        concepts={(concepts ?? []).map((c) => ({ id: c.id, name: c.name, hasAccount: Boolean(c.account_id) }))}
        accountingAccounts={(accountingAccounts ?? []).map((a) => ({ id: a.id, label: `${a.code} · ${a.name}` }))}
      />
    </div>
  );
}
