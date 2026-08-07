import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsContent, TabsList, TabsTrigger } from "@eltanque/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney, fmtDate } from "@/lib/format";
import { BankAccountForm, CashBoxForm, PayableForm, ReceiptForm, SettlePayable, TransactionForm } from "./finance-forms";

export default async function FinancePage() {
  await requireActiveDealer();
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

  const paidByReceivable = new Map<string, number>();
  for (const am of amortizations ?? []) {
    paidByReceivable.set(am.receivable_id, (paidByReceivable.get(am.receivable_id) ?? 0) + (am.paid_amount ?? 0));
  }

  return (
    <div>
      <PageHeader title="Finanzas" description="Bancos, cajas, movimientos, cuentas por cobrar y por pagar" />

      <Tabs defaultValue="accounts">
        <TabsList>
          <TabsTrigger value="accounts">Bancos</TabsTrigger>
          <TabsTrigger value="transactions">Movimientos</TabsTrigger>
          <TabsTrigger value="cashboxes">Cajas</TabsTrigger>
          <TabsTrigger value="receivables">Por cobrar</TabsTrigger>
          <TabsTrigger value="payables">Por pagar</TabsTrigger>
        </TabsList>

        <TabsContent value="accounts" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva cuenta bancaria</h3>
            <BankAccountForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Banco</TableHead><TableHead>Titular</TableHead><TableHead>Número</TableHead><TableHead>Moneda</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {accounts?.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-medium">{a.name}</TableCell>
                  <TableCell>{a.account_type || "-"}</TableCell>
                  <TableCell className="font-mono text-xs">{a.account_no || "-"}</TableCell>
                  <TableCell><Badge variant="outline">{a.currency}</Badge></TableCell>
                </TableRow>
              ))}
              {!accounts?.length ? <TableRow><TableCell colSpan={4} className="text-muted-foreground">Sin cuentas</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="transactions" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nuevo movimiento</h3>
            <TransactionForm accounts={accountOptions} costCenters={costCenterOptions} />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Fecha</TableHead><TableHead>Cuenta</TableHead><TableHead>Concepto</TableHead>
              <TableHead className="text-right">Monto</TableHead><TableHead>Tipo</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {txns?.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="whitespace-nowrap text-xs">{fmtDate(t.created_at)}</TableCell>
                  <TableCell>{t.bank_accounts?.name ?? "-"}</TableCell>
                  <TableCell className="max-w-[240px] truncate text-muted-foreground">{t.note || "-"}</TableCell>
                  <TableCell className={`text-right font-medium ${t.type === "deposit" ? "text-emerald-600" : "text-rose-600"}`}>
                    {t.type === "deposit" ? "+" : "-"}{fmtMoney(t.amount, t.currency)}
                  </TableCell>
                  <TableCell className="capitalize"><Badge variant={t.type === "deposit" ? "success" : "destructive"}>{t.type}</Badge></TableCell>
                </TableRow>
              ))}
              {!txns?.length ? <TableRow><TableCell colSpan={5} className="text-muted-foreground">Sin movimientos</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="cashboxes" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva caja</h3>
            <CashBoxForm />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Nombre</TableHead><TableHead className="text-right">Saldo</TableHead><TableHead>Moneda</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {boxes?.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-medium">{b.name}</TableCell>
                  <TableCell className="text-right">{fmtMoney(b.balance, b.currency)}</TableCell>
                  <TableCell><Badge variant="outline">{b.currency}</Badge></TableCell>
                </TableRow>
              ))}
              {!boxes?.length ? <TableRow><TableCell colSpan={3} className="text-muted-foreground">Sin cajas</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="receivables" className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Orden</TableHead><TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Pagado</TableHead><TableHead className="text-right">Pendiente</TableHead>
              <TableHead>Estado</TableHead><TableHead>Cobrar</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {receivables?.map((r) => {
                const paid = paidByReceivable.get(r.id) ?? 0;
                const remaining = r.total - paid;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">{r.sale_orders?.order_no ?? "-"}</TableCell>
                    <TableCell className="text-right">{fmtMoney(r.total, r.sale_orders?.sale_currency ?? "DOP")}</TableCell>
                    <TableCell className="text-right">{fmtMoney(paid, r.sale_orders?.sale_currency ?? "DOP")}</TableCell>
                    <TableCell className="text-right text-rose-600">{fmtMoney(remaining, r.sale_orders?.sale_currency ?? "DOP")}</TableCell>
                    <TableCell className="capitalize"><Badge variant={r.status === "paid" ? "success" : r.status === "defaulted" ? "destructive" : "warning"}>{r.status}</Badge></TableCell>
                    <TableCell>{r.status !== "paid" ? <ReceiptForm receivableId={r.id} remaining={remaining} /> : <span className="text-xs text-muted-foreground">Liquidado</span>}</TableCell>
                  </TableRow>
                );
              })}
              {!receivables?.length ? <TableRow><TableCell colSpan={6} className="text-muted-foreground">Sin cuentas por cobrar</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="payables" className="space-y-4">
          <div className="max-w-xl rounded-lg border p-4">
            <h3 className="mb-3 text-sm font-semibold">Nueva cuenta por pagar</h3>
            <PayableForm suppliers={suppliers ?? []} />
          </div>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Descripción</TableHead><TableHead>Proveedor</TableHead>
              <TableHead className="text-right">Monto</TableHead><TableHead>Vence</TableHead><TableHead>Estado</TableHead><TableHead>Acción</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {payables?.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-[260px] truncate">{p.description}</TableCell>
                  <TableCell className="text-muted-foreground">{p.suppliers?.name ?? "-"}</TableCell>
                  <TableCell className="text-right">{fmtMoney(p.amount, p.currency)}</TableCell>
                  <TableCell>{p.due_date ? fmtDate(p.due_date) : "-"}</TableCell>
                  <TableCell className="capitalize"><Badge variant={p.status === "paid" ? "success" : "warning"}>{p.status}</Badge></TableCell>
                  <TableCell>{p.status !== "paid" ? <SettlePayable payableId={p.id} /> : <span className="text-xs text-muted-foreground">Pagado</span>}</TableCell>
                </TableRow>
              ))}
              {!payables?.length ? <TableRow><TableCell colSpan={6} className="text-muted-foreground">Sin cuentas por pagar</TableCell></TableRow> : null}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </div>
  );
}
