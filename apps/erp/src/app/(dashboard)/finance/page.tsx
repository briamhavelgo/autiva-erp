import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { FinanceClient } from "./finance-client";

export default async function FinancePage() {
  const session = await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: accounts }, { data: txns }, { data: boxes }, { data: receivables }, { data: amortizations }, { data: payables }, { data: costCenters }, { data: suppliers }] = await Promise.all([
    supabase.from("bank_accounts").select("*").order("name"),
    supabase.from("transactions").select("*, bank_accounts(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("cash_boxes").select("*").order("name"),
    supabase.from("receivables").select("*, sale_orders(order_no, sale_currency)").order("created_at", { ascending: false }).limit(50),
    supabase.from("amortizations").select("receivable_id, amount, paid_amount, status").order("due_date"),
    supabase.from("payables").select("*, suppliers(name)").order("created_at", { ascending: false }).limit(50),
    supabase.from("cost_centers").select("id, name").order("name"),
    supabase.from("suppliers").select("id, name").order("name")
  ]);

  const accountOptions = (accounts ?? []).map((a) => ({ id: a.id, label: `${a.name} (${a.currency})` }));
  const costCenterOptions = costCenters ?? [];
  const supplierOptions = (suppliers ?? []).map((s) => ({ id: s.id, name: s.name }));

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
        txns={(txns ?? []).map((t) => ({ id: t.id, created_at: t.created_at, account: t.bank_accounts?.name ?? null, note: t.note, amount: t.amount, currency: t.currency, type: t.type }))}
        boxes={(boxes ?? []).map((b) => ({ id: b.id, name: b.name, balance: b.balance, currency: b.currency }))}
        receivables={(receivables ?? []).map((r) => {
          const paid = paidByReceivable.get(r.id) ?? 0;
          const currency = r.sale_orders?.sale_currency ?? "DOP";
          return {
            id: r.id,
            order_no: r.sale_orders?.order_no ?? null,
            currency,
            total: r.total,
            paid,
            remaining: r.total - paid,
            status: r.status
          };
        })}
        payables={(payables ?? []).map((p) => ({ id: p.id, description: p.description, supplier: p.suppliers?.name ?? null, amount: p.amount, currency: p.currency, due_date: p.due_date, status: p.status }))}
        accountOptions={accountOptions}
        costCenters={costCenterOptions}
        supplierOptions={supplierOptions}
      />
    </div>
  );
}
