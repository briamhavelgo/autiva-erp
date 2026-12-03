import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { CashBoxDetail } from "./cash-box-detail";

export default async function CashBoxDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const { data: box } = await supabase
    .from("cash_boxes")
    .select("*, branches(name)")
    .eq("id", id)
    .maybeSingle();
  if (!box) notFound();

  const [{ data: movements }, { data: audits }, { data: branches }, { data: accountingAccounts }] = await Promise.all([
    supabase
      .from("transactions")
      .select("id, date, type, amount, currency, counterparty, note, record_status, void_reason, origin_type, transfer_group_id, profiles!transactions_created_by_fkey(full_name)")
      .eq("cash_box_id", id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("cash_box_audits")
      .select("*, profiles!cash_box_audits_closed_by_fkey(full_name)")
      .eq("cash_box_id", id)
      .order("closed_at", { ascending: false })
      .limit(50),
    supabase.from("branches").select("id, name, is_main").order("is_main", { ascending: false }),
    supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", session.profile.dealer_id!).eq("is_active", true).eq("is_postable", true).order("code")
  ]);

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button asChild variant="outline" size="sm">
          <Link href="/finance">Volver a finanzas</Link>
        </Button>
      </div>
      <PageHeader
        title={box.name}
        description={`${box.branches?.name ?? "Sin sucursal"} · ${box.currency} · ${box.is_active ? "Activa" : "Inactiva"}`}
      />
      <CashBoxDetail
        role={session.profile.role}
        box={{
          id: box.id,
          name: box.name,
          branchId: box.branch_id,
          branch: box.branches?.name ?? null,
          balance: Number(box.balance),
          opening_balance: Number(box.opening_balance),
          currency: box.currency,
          is_active: box.is_active,
          open_at: box.open_at,
          closed_at: box.closed_at,
          accounting_account_id: box.accounting_account_id,
          adjustment_account_id: box.adjustment_account_id
        }}
        branches={(branches ?? []).map((branch) => ({ id: branch.id, name: branch.name, is_main: branch.is_main }))}
        accountingAccounts={accountingAccounts ?? []}
        movements={(movements ?? []).map((movement) => ({
          id: movement.id,
          date: movement.date,
          type: movement.type,
          amount: Number(movement.amount),
          currency: movement.currency,
          counterparty: movement.counterparty,
          note: movement.note,
          record_status: movement.record_status,
          void_reason: movement.void_reason,
          origin_type: movement.origin_type,
          transfer_group_id: movement.transfer_group_id,
          createdBy: movement.profiles?.full_name ?? null
        }))}
        audits={(audits ?? []).map((audit) => ({
          id: audit.id,
          openedAt: audit.opened_at,
          closedAt: audit.closed_at,
          openedBy: audit.opened_by,
          closedBy: audit.profiles?.full_name ?? null,
          openingBalance: Number(audit.opening_balance),
          expectedBalance: Number(audit.expected_balance),
          countedBalance: Number(audit.counted_balance),
          difference: Number(audit.difference ?? 0),
          notes: audit.notes
        }))}
      />
    </div>
  );
}
