import { randomUUID } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";
import { groupReceiptPayments } from "@/lib/receivable-receipt-lines";
import { ReceivableDetail } from "./receivable-detail";

export default async function ReceivableDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const supabase = await createSupabaseServerClient();

  const { data: receivable } = await supabase
    .from("receivables")
    .select("*, customers(full_name, phone), sale_orders(order_no, sale_currency)")
    .eq("id", id)
    .maybeSingle();
  if (!receivable) notFound();

  const [{ data: amortizations }, { data: payments }, { data: cashBoxes }, { data: bankAccounts }] = await Promise.all([
    supabase
      .from("amortizations")
      .select("id, due_date, amount, paid_amount, itbis_retained, status")
      .eq("receivable_id", id)
      .order("due_date"),
    supabase
      .from("payments")
      .select("id, receipt_id, date, created_at, amount, itbis_retained, method, note, reference, amortization_id, bank_account_id, cash_box_id, profiles!payments_created_by_fkey(full_name)")
      .eq("receivable_id", id)
      .eq("record_status", "active")
      .order("created_at", { ascending: false }),
    supabase
      .from("cash_boxes")
      .select("id, name, currency, is_active, open_at, closed_at")
      .order("name"),
    supabase
      .from("bank_accounts")
      .select("id, name, currency, is_active")
      .order("name")
  ]);
  const journalPayments = permissions.has("finance.view")
    ? await supabase.from("payments").select("id")
      .eq("receivable_id", id).eq("dealer_id", session.profile.dealer_id!).then(({ data }) => data ?? [])
    : [];

  const paid = (amortizations ?? []).reduce((sum, a) => sum + Number(a.paid_amount ?? 0), 0);
  const total = Number(receivable.total);
  const today = new Date().toISOString().slice(0, 10);
  const cashBoxNames = new Map((cashBoxes ?? []).map((box) => [box.id, box.name]));
  const bankNames = new Map((bankAccounts ?? []).map((bank) => [bank.id, bank.name]));

  return (
    <div>
      <PageHeader
        title={`Cuenta por cobrar${receivable.sale_orders?.order_no ? ` · ${receivable.sale_orders.order_no}` : ""}`}
        description={receivable.customers?.full_name ?? receivable.description ?? "Consumidor final"}
      />
      <ReceivableDetail
        role={session.profile.role}
        receivable={{
          id: receivable.id,
          customer: receivable.customers?.full_name ?? null,
          customerPhone: receivable.customers?.phone ?? null,
          orderNo: receivable.sale_orders?.order_no ?? null,
          orderId: receivable.sale_order_id,
          currency: receivable.sale_orders?.sale_currency ?? receivable.currency,
          principal: Number(receivable.principal),
          interest: Number(receivable.interest),
          total,
          paid,
          remaining: total - paid,
          startDate: receivable.start_date,
          termMonths: receivable.term_months,
          nextDueDate: receivable.next_due_date,
          status: receivable.status
        }}
        amortizations={(amortizations ?? []).map((a) => ({
          id: a.id,
          dueDate: a.due_date,
          amount: Number(a.amount),
          paid: Number(a.paid_amount ?? 0),
          remaining: Math.round((Number(a.amount) - Number(a.paid_amount ?? 0)) * 100) / 100,
          itbisRetained: Number(a.itbis_retained ?? 0),
          status: a.status,
          paymentId: randomUUID()
        }))}
        payments={groupReceiptPayments((payments ?? []).map((p) => ({
          id: p.id,
          receiptId: p.receipt_id,
          date: p.date,
          createdAt: p.created_at,
          amount: Number(p.amount),
          itbisRetained: Number(p.itbis_retained ?? 0),
          method: p.method,
          note: p.note,
          createdBy: p.profiles?.full_name ?? null,
          reference: p.reference ?? null,
          destination:
            (p.bank_account_id ? bankNames.get(p.bank_account_id) : p.cash_box_id ? cashBoxNames.get(p.cash_box_id) : null) ?? null,
          canVoid: p.amortization_id !== null
        })))}
        cashBoxes={(cashBoxes ?? [])
          .filter((box) => box.is_active && box.open_at && !box.closed_at)
          .map((box) => ({ id: box.id, name: box.name, currency: box.currency }))}
        bankAccounts={(bankAccounts ?? [])
          .filter((bank) => bank.is_active)
          .map((bank) => ({ id: bank.id, name: bank.name, currency: bank.currency }))}
        today={today}
      />
      {journalPayments.map((payment) => (
        <JournalEntryPanel
          key={payment.id}
          sources={[{ sourceType: "payment_collection", sourceId: payment.id }]}
          journalHref="/accounting/journal"
        />
      ))}
    </div>
  );
}
