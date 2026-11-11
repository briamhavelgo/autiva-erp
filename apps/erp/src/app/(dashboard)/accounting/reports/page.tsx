import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoney } from "@/lib/format";
import { buildBalanceSheet, buildIncomeStatement, type AccountingAccountMeta } from "@/lib/accounting-reports";
import { trialBalance } from "@/lib/accounting-reconciliation";

export default async function AccountingReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const filters = await searchParams;
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: accounts } = await supabase
    .from("accounting_accounts")
    .select("id, code, name, type")
    .eq("dealer_id", dealerId)
    .order("code");

  let entryQuery = supabase
    .from("journal_entries")
    .select("id, entry_date, description, status, source_type")
    .eq("dealer_id", dealerId)
    .in("status", ["posted", "reversed"])
    .order("entry_date", { ascending: false })
    .limit(2000);
  if (filters.from) entryQuery = entryQuery.gte("entry_date", filters.from);
  if (filters.to) entryQuery = entryQuery.lte("entry_date", filters.to);
  if (filters.source_type) entryQuery = entryQuery.eq("source_type", filters.source_type);
  const { data: entries } = await entryQuery;

  const entryIds = (entries ?? []).map((entry) => entry.id);
  let lineQuery = supabase
    .from("journal_lines")
    .select("entry_id, account_id, debit, credit, currency")
    .eq("dealer_id", dealerId)
    .in("entry_id", entryIds.length ? entryIds : ["00000000-0000-0000-0000-000000000000"]);
  if (filters.account_id) lineQuery = lineQuery.eq("account_id", filters.account_id);
  const { data: lines } = await lineQuery;

  const accountList = (accounts ?? []) as AccountingAccountMeta[];
  const reportLines = (lines ?? []).map((line) => ({
    accountId: line.account_id,
    debit: String(line.debit),
    credit: String(line.credit)
  }));
  const trial = trialBalance(reportLines);
  const income = buildIncomeStatement(accountList, reportLines);
  const balance = buildBalanceSheet(accountList, reportLines);
  const accountsById = new Map(accountList.map((account) => [account.id, account]));
  const entriesById = new Map((entries ?? []).map((entry) => [entry.id, entry]));
  const exportParams = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) exportParams.set(key, value);

  return (
    <div className="space-y-6">
      <PageHeader title="Estados financieros" description="Balance de comprobación, resultados y situación financiera desde asientos contabilizados" />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm">
          <Link href={`/api/accounting/reports/export?${exportParams.toString()}`}>Exportar CSV</Link>
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={filters.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={filters.to} /></div>
            <div className="space-y-1">
              <Label htmlFor="source_type">Origen</Label>
              <select id="source_type" name="source_type" defaultValue={filters.source_type ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {["invoice_revenue", "invoice_cost", "payment_collection", "supplier_tax_document", "supplier_tax_payment", "commission_accrued", "commission_paid", "transaction_transfer"].map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account_id">Cuenta</Label>
              <select id="account_id" name="account_id" defaultValue={filters.account_id ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todas</option>
                {accountList.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
              </select>
            </div>
            <div className="sm:col-span-4"><Button type="submit" size="sm">Aplicar filtros</Button></div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Resultados</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex justify-between"><span>Ingresos</span><b>{fmtMoney(income.incomeTotal, "DOP")}</b></p>
            <p className="flex justify-between"><span>Gastos y costo</span><b>{fmtMoney(income.expenseTotal, "DOP")}</b></p>
            <p className="flex justify-between border-t pt-2 text-base"><span>Resultado neto</span><b>{fmtMoney(income.netIncome, "DOP")}</b></p>
            {income.income.map((row) => <p key={row.account.id} className="flex justify-between text-muted-foreground"><span>{row.account.code} · {row.account.name}</span><span>{fmtMoney(row.amount, "DOP")}</span></p>)}
            {income.expenses.map((row) => <p key={row.account.id} className="flex justify-between text-muted-foreground"><span>{row.account.code} · {row.account.name}</span><span>{fmtMoney(row.amount, "DOP")}</span></p>)}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Situación financiera</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex justify-between"><span>Activos</span><b>{fmtMoney(balance.assets, "DOP")}</b></p>
            <p className="flex justify-between"><span>Pasivos</span><b>{fmtMoney(balance.liabilities, "DOP")}</b></p>
            <p className="flex justify-between"><span>Patrimonio + resultado</span><b>{fmtMoney(balance.equity, "DOP")}</b></p>
            <p className="flex justify-between border-t pt-2"><span>Resultado incorporado</span><b>{fmtMoney(balance.netIncome, "DOP")}</b></p>
            <Badge variant={balance.balanced ? "default" : "destructive"}>{balance.balanced ? "Balanceado" : "Descuadrado"}</Badge>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Balance de comprobación</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="p-2">Cuenta</th><th className="p-2 text-right">Débito</th><th className="p-2 text-right">Crédito</th><th className="p-2 text-right">Saldo</th></tr></thead>
            <tbody>
              {trial.rows.map((row) => {
                const account = accountsById.get(row.accountId);
                return <tr key={row.accountId} className="border-b"><td className="p-2">{account ? `${account.code} · ${account.name}` : row.accountId}</td><td className="p-2 text-right">{fmtMoney(Number(row.debitCents) / 100, "DOP")}</td><td className="p-2 text-right">{fmtMoney(Number(row.creditCents) / 100, "DOP")}</td><td className="p-2 text-right">{fmtMoney(Number(row.balanceCents) / 100, "DOP")}</td></tr>;
              })}
            </tbody>
            <tfoot><tr className="font-semibold"><td className="p-2">Totales</td><td className="p-2 text-right">{fmtMoney(Number(trial.totalDebitCents) / 100, "DOP")}</td><td className="p-2 text-right">{fmtMoney(Number(trial.totalCreditCents) / 100, "DOP")}</td><td className="p-2 text-right">{trial.balanced ? "OK" : "Diferencia"}</td></tr></tfoot>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Mayor reciente</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {(lines ?? []).slice(0, 100).map((line, index) => {
            const entry = entriesById.get(line.entry_id);
            const account = accountsById.get(line.account_id);
            return (
              <div key={`${line.entry_id}-${index}`} className="flex flex-wrap justify-between gap-2 border-b pb-1">
                <span>{entry ? `${fmtDate(entry.entry_date)} · ${entry.description}` : line.entry_id}</span>
                <span className="text-muted-foreground">{account ? `${account.code} · ${account.name}` : line.account_id} · D {fmtMoney(Number(line.debit), line.currency)} / C {fmtMoney(Number(line.credit), line.currency)}</span>
              </div>
            );
          })}
          {(lines ?? []).length === 0 ? <p className="text-muted-foreground">No hay asientos contabilizados para los filtros.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
