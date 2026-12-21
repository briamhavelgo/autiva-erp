import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { PageHeader } from "@/components/page-header";
import { PettyCashClient } from "./petty-cash-client";

export default async function PettyCashPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();

  const canEdit = permissions.has("finance.petty_cash");
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [
    { data: pettyBoxes },
    { data: cashBoxes },
    { data: profiles },
    { data: disbursements },
    { data: replenishments },
    { data: concepts },
    { data: accounts },
    { data: open606Payables },
    { data: bankAccounts }
  ] = await Promise.all([
    supabase
      .from("petty_cash_boxes")
      .select("id, cash_box_id, custodian_profile_id, supervisor_profile_id, permanent_fund_amount, max_disbursement_amount, replenishment_threshold_amount, is_active")
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("cash_boxes")
      .select("id, name, currency, balance, accounting_account_id, is_active")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("profiles")
      .select("id, full_name, role")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .order("full_name"),
    supabase
      .from("petty_cash_disbursements")
      .select("id, petty_cash_box_id, disbursement_date, amount, returned_amount, net_amount, currency, beneficiary, description, status, formalization_kind, replenishment_id, payable_id")
      .eq("dealer_id", dealerId)
      .order("disbursement_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("petty_cash_replenishments")
      .select("id, petty_cash_box_id, request_date, total_amount, currency, status, requested_by, approved_by, bank_account_id, payment_reference")
      .eq("dealer_id", dealerId)
      .order("request_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("transaction_concepts")
      .select("id, name, account_id")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .not("account_id", "is", null)
      .order("name"),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .eq("is_postable", true)
      .eq("type", "expense")
      .order("code"),
    supabase
      .from("payables")
      .select("id, description, amount, currency, supplier_tax_document_id")
      .eq("dealer_id", dealerId)
      .eq("status", "open")
      .not("supplier_tax_document_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("bank_accounts")
      .select("id, name, currency, accounting_account_id")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .not("accounting_account_id", "is", null)
      .order("name")
  ]);

  // Un vale se formaliza contra una cuenta de gasto: ni la cuenta suelta ni la del concepto pueden ser de otro tipo.
  const expenseAccountIds = new Set((accounts ?? []).map((a) => a.id));
  const profileNameById = new Map((profiles ?? []).map((p) => [p.id, p.full_name ?? "Usuario"]));
  const cashBoxById = new Map((cashBoxes ?? []).map((c) => [c.id, c]));
  const selectedSource =
    params.source_type && params.source_id && ["petty_cash_disbursement", "petty_cash_replenishment", "supplier_tax_payment"].includes(params.source_type)
      ? [{ sourceType: params.source_type, sourceId: params.source_id }]
      : [];

  const supplierTaxPaymentIdByDisbursementId = new Map<string, string>();
  const formalized606 = (disbursements ?? [])
    .filter((d) => d.formalization_kind === "supplier_606" && (d.status === "formalized" || d.status === "replenished") && d.payable_id);
  const payableIds = [...new Set(formalized606.map((d) => d.payable_id).filter((id): id is string => Boolean(id)))];
  if (payableIds.length > 0) {
    const { data: linkedPayables } = await supabase
      .from("payables")
      .select("id, supplier_tax_document_id")
      .eq("dealer_id", dealerId)
      .in("id", payableIds)
      .not("supplier_tax_document_id", "is", null);
    const docIdByPayableId = new Map((linkedPayables ?? []).map((p) => [p.id, p.supplier_tax_document_id]));
    const docIds = [...new Set((linkedPayables ?? []).map((p) => p.supplier_tax_document_id).filter((id): id is string => Boolean(id)))];
    if (docIds.length > 0) {
      const { data: docPayments } = await supabase
        .from("supplier_tax_document_payments")
        .select("id, document_id")
        .eq("dealer_id", dealerId)
        .in("document_id", docIds)
        .order("created_at", { ascending: false });
      const paymentByDocId = new Map<string, string>();
      for (const dp of docPayments ?? []) {
        if (!paymentByDocId.has(dp.document_id)) paymentByDocId.set(dp.document_id, dp.id);
      }
      for (const d of formalized606) {
        const docId = d.payable_id ? docIdByPayableId.get(d.payable_id) : null;
        const pid = docId ? paymentByDocId.get(docId) : null;
        if (pid) supplierTaxPaymentIdByDisbursementId.set(d.id, pid);
      }
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caja chica en contabilidad"
        description="Fondo fijo parametrizable, vales, devolución de sobrantes, formalización contable/606 y reposiciones segregadas"
        backHref="/accounting"
        backLabel="Volver a contabilidad"
      />

      {selectedSource.length > 0 ? (
        <JournalEntryPanel sources={selectedSource} journalHref="/accounting?tab=journal" />
      ) : null}

      <PettyCashClient
        canEdit={canEdit}
        initialDisbursementSubmissionId={randomUUID()}
        boxes={(pettyBoxes ?? []).map((b) => {
          const cb = cashBoxById.get(b.cash_box_id);
          return {
            id: b.id,
            cashBoxId: b.cash_box_id,
            name: cb?.name ?? "Caja",
            currency: cb?.currency ?? "DOP",
            balance: Number(cb?.balance ?? 0),
            permanentFundAmount: Number(b.permanent_fund_amount),
            maxDisbursementAmount: b.max_disbursement_amount == null ? null : Number(b.max_disbursement_amount),
            replenishmentThresholdAmount: b.replenishment_threshold_amount == null ? null : Number(b.replenishment_threshold_amount),
            custodianName: profileNameById.get(b.custodian_profile_id) ?? "Custodio",
            supervisorName: b.supervisor_profile_id ? profileNameById.get(b.supervisor_profile_id) ?? null : null,
            isActive: b.is_active
          };
        })}
        cashBoxOptions={(cashBoxes ?? [])
          .filter((c) => Boolean(c.accounting_account_id))
          .map((c) => ({ id: c.id, name: c.name, currency: c.currency }))}
        profileOptions={(profiles ?? []).map((p) => ({ id: p.id, name: p.full_name ?? "Usuario" }))}
        disbursements={(disbursements ?? []).map((d) => ({
          id: d.id,
          pettyCashBoxId: d.petty_cash_box_id,
          date: d.disbursement_date,
          amount: Number(d.amount),
          returnedAmount: Number(d.returned_amount),
          netAmount: Number(d.net_amount),
          currency: d.currency,
          beneficiary: d.beneficiary,
          description: d.description,
          status: d.status,
          formalizationKind: d.formalization_kind,
          supplierTaxPaymentId: supplierTaxPaymentIdByDisbursementId.get(d.id) ?? null
        }))}
        replenishments={(replenishments ?? []).map((r) => ({
          id: r.id,
          pettyCashBoxId: r.petty_cash_box_id,
          date: r.request_date,
          totalAmount: Number(r.total_amount),
          currency: r.currency,
          status: r.status,
          requestedByName: profileNameById.get(r.requested_by) ?? "Usuario",
          canApprove: r.requested_by !== session.profile.id,
          paymentReference: r.payment_reference
        }))}
        conceptOptions={(concepts ?? [])
          .filter((c) => c.account_id != null && expenseAccountIds.has(c.account_id))
          .map((c) => ({ id: c.id, name: c.name }))}
        accountOptions={(accounts ?? []).map((a) => ({ id: a.id, label: `${a.code} · ${a.name}` }))}
        payable606Options={(open606Payables ?? []).map((p) => ({
          id: p.id,
          label: `${p.description} (${p.currency} ${Number(p.amount).toFixed(2)})`
        }))}
        bankOptions={(bankAccounts ?? []).map((b) => ({ id: b.id, name: `${b.name} (${b.currency})`, currency: b.currency }))}
      />
    </div>
  );
}
