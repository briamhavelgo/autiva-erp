import { randomUUID } from "node:crypto";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { FinanceClient } from "./finance-client";

export default async function FinancePage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: accounts }, { data: txns }, { data: boxes }, { data: receivables }, { data: amortizations }, { data: payables }, { data: costCenters }, { data: suppliers }, { data: taxDocuments }, { data: commissions }, { data: branches }] = await Promise.all([
    supabase.from("bank_accounts").select("*").order("name"),
    supabase.from("transactions").select("*, bank_accounts(name), cash_boxes(name)").order("created_at", { ascending: false }).limit(100),
    supabase.from("cash_boxes").select("*, branches(name)").order("name"),
    supabase.from("receivables").select("*, sale_orders(order_no, sale_currency), customers(full_name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("amortizations").select("receivable_id, amount, paid_amount, status").order("due_date"),
    supabase.from("payables").select("*, suppliers(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("cost_centers").select("id, name").order("name"),
    supabase.from("suppliers").select("id, name").order("name"),
    supabase.from("supplier_tax_documents").select("id, supplier_id, ncf, currency, exchange_rate").eq("record_status", "active").order("issue_date", { ascending: false }).limit(500),
    supabase.from("commissions").select("id, rate, amount, currency, status, created_at, sale_order_id, sale_orders(order_no), profiles!commissions_salesperson_id_fkey(full_name)").order("created_at", { ascending: false }).limit(500),
    supabase.from("branches").select("id, name, is_main").order("is_main", { ascending: false })
  ]);

  const payableIds = (payables ?? []).map((payable) => payable.id);
  const { data: payments, error: paymentsError } = payableIds.length
    ? await supabase.from("payments").select("id, payable_id, amount, record_status").eq("dealer_id", session.dealer?.id ?? "").in("payable_id", payableIds)
    : { data: [], error: null };
  if (paymentsError) throw new Error("No se pudieron leer los pagos aplicados a las cuentas por pagar.");
  const paymentIds = (payments ?? []).map((payment) => payment.id);
  const { data: fiscalPayments, error: fiscalPaymentsError } = paymentIds.length
    ? await supabase.from("supplier_tax_document_payments").select("payment_id, itbis_retained, isr_retained, record_status").eq("dealer_id", session.dealer?.id ?? "").in("payment_id", paymentIds)
    : { data: [], error: null };
  if (fiscalPaymentsError) throw new Error("No se pudieron leer las retenciones registradas para las cuentas por pagar.");

  const costCenterOptions = costCenters ?? [];
  const supplierOptions = (suppliers ?? []).map((s) => ({ id: s.id, name: s.name }));
  const fiscalByPayment = new Map((fiscalPayments ?? []).map((event) => [event.payment_id, event]));
  const paidByPayable = new Map<string, number>();
  for (const payment of payments ?? []) {
    if (payment.record_status === "voided" || !payment.payable_id) continue;
    const fiscalPayment = fiscalByPayment.get(payment.id);
    const amount = Number(payment.amount) + (fiscalPayment?.record_status === "active" ? Number(fiscalPayment.itbis_retained) + Number(fiscalPayment.isr_retained) : 0);
    paidByPayable.set(payment.payable_id, (paidByPayable.get(payment.payable_id) ?? 0) + amount);
  }
  const today = new Date().toISOString().slice(0, 10);
  const openBoxes = (boxes ?? []).filter((b) => b.is_active && b.open_at && !b.closed_at);
  const transferOptions = [
    ...(accounts ?? []).map((a) => ({ value: `bank:${a.id}`, label: `Banco · ${a.name} (${a.currency})` })),
    ...openBoxes.map((b) => ({ value: `cash:${b.id}`, label: `Caja · ${b.name} (${b.currency})` }))
  ];
  const cashBoxOptions = openBoxes.map((b) => ({ id: b.id, name: b.name, currency: b.currency }));

  const paidByReceivable = new Map<string, number>();
  for (const am of amortizations ?? []) {
    paidByReceivable.set(am.receivable_id, (paidByReceivable.get(am.receivable_id) ?? 0) + (am.paid_amount ?? 0));
  }

  return (
    <div>
      <PageHeader title="Finanzas" description="Bancos, cajas, movimientos, cuentas por cobrar y por pagar" />
      <FinanceClient
        role={session.profile.role}
        accounts={(accounts ?? []).map((a) => ({ id: a.id, name: a.name, account_type: a.account_type, account_no: a.account_no, currency: a.currency }))}
        txns={(txns ?? []).map((t) => ({
          id: t.id,
          date: t.date,
          created_at: t.created_at,
          source: t.bank_accounts?.name ?? t.cash_boxes?.name ?? null,
          source_kind: t.bank_accounts ? "bank" : t.cash_boxes ? "cash" : null,
          counterparty: t.counterparty,
          note: t.note,
          amount: Number(t.amount),
          currency: t.currency,
          type: t.type,
          record_status: t.record_status,
          void_reason: t.void_reason
        }))}
        boxes={(boxes ?? []).map((b) => ({
          id: b.id,
          name: b.name,
          branch: b.branches?.name ?? null,
          balance: Number(b.balance),
          currency: b.currency,
          is_active: b.is_active,
          open_at: b.open_at,
          closed_at: b.closed_at,
          opening_balance: Number(b.opening_balance)
        }))}
        receivables={(receivables ?? []).map((r) => {
          const paid = paidByReceivable.get(r.id) ?? 0;
          const currency = r.sale_orders?.sale_currency ?? "DOP";
          return {
            id: r.id,
            order_no: r.sale_orders?.order_no ?? null,
            customer: r.customers?.full_name ?? null,
            currency,
            total: r.total,
            paid,
            remaining: Math.round((Number(r.total) - paid) * 100) / 100,
            next_due_date: r.next_due_date,
            status: r.status,
            payment_id: randomUUID()
          };
        })}
        commissions={(commissions ?? []).map((c) => ({
          id: c.id,
          order_no: c.sale_orders?.order_no ?? null,
          sale_order_id: c.sale_order_id,
          salesperson: c.profiles?.full_name ?? null,
          rate: Number(c.rate),
          amount: Number(c.amount),
          currency: c.currency,
          status: c.status,
          created_at: c.created_at
        }))}
        payables={(payables ?? []).map((p) => {
          const paid = paidByPayable.get(p.id) ?? 0;
          return {
            id: p.id,
            description: p.description,
            supplier: p.suppliers?.name ?? null,
            supplier_id: p.supplier_id,
            amount: Number(p.amount),
            paid,
            remaining: Math.max(Number(p.amount) - paid, 0),
            currency: p.currency,
            due_date: p.due_date,
            status: p.status,
            payment_id: randomUUID(),
            taxDocuments: (taxDocuments ?? []).filter((document) => p.supplier_id !== null && document.supplier_id === p.supplier_id && document.currency === p.currency).map((document) => ({ id: document.id, ncf: document.ncf, currency: document.currency, exchange_rate: Number(document.exchange_rate) })),
            today
          };
        })}
        costCenters={costCenterOptions}
        supplierOptions={supplierOptions}
        branches={(branches ?? []).map((b) => ({ id: b.id, name: b.name, is_main: b.is_main }))}
        cashBoxOptions={cashBoxOptions}
        transferOptions={transferOptions}
        today={today}
      />
    </div>
  );
}
