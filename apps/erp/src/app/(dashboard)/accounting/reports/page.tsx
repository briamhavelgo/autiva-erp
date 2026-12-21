import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { AccountingReportExportButtons } from "@/components/accounting-report-export-buttons";
import { fmtDate, fmtMoney } from "@/lib/format";
import { fetchAccountingReportData, fetchCashAccountIds } from "@/lib/accounting-report-query";
import {
  buildAccountingCashFlowStatement,
  compareMetric,
  parseAccountingStatement,
  parseAccountingStructure
} from "@/lib/accounting-reports";

export default async function AccountingReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const filters = await searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const cashAccountIds = await fetchCashAccountIds(supabase, dealerId);
  const [{ data: profile }, report] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency")
      .eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    fetchAccountingReportData(supabase, dealerId, {
      from: filters.from,
      to: filters.to,
      sourceType: filters.source_type,
      accountId: filters.account_id,
      structure: filters.structure,
      compareFrom: filters.compare_from,
      compareTo: filters.compare_to,
      cashAccountIds
    })
  ]);
  const baseCurrency = profile?.base_currency ?? "DOP";
  const { accounts: accountList, entries, lines, trial, income, balance, equityChanges, comparison } = report;
  const accountsById = new Map(accountList.map((account) => [account.id, account]));
  const entriesById = new Map(entries.map((entry) => [entry.id, entry]));
  const cashFlow = buildAccountingCashFlowStatement(lines, entries, cashAccountIds, accountList);

  return (
    <div className="space-y-6">
      <PageHeader title="Estados financieros" description="Balance de comprobación, resultados y situación financiera en la moneda base del dealer" />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <AccountingReportExportButtons formId="accounting-report-filters" />
      </div>

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form id="accounting-report-filters" className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={filters.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={filters.to} /></div>
            <div className="space-y-1">
              <Label htmlFor="source_type">Origen</Label>
              <select id="source_type" name="source_type" defaultValue={filters.source_type ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {["invoice_revenue", "invoice_cost", "payment_collection", "supplier_tax_document", "supplier_tax_payment", "consignment_settlement_payment", "commission_accrued", "commission_paid", "vehicle_cost_component", "vehicle_cost_cogs_adjustment", "trade_in_received", "transaction_transfer", "opening", "opening_import", "year_close"].map((source) => <option key={source} value={source}>{source}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account_id">Cuenta</Label>
              <select id="account_id" name="account_id" defaultValue={filters.account_id ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todas</option>
                {accountList.map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="statement">Estado a imprimir/exportar</Label>
              <select id="statement" name="statement" defaultValue={parseAccountingStatement(filters.statement)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="all">Todos</option>
                <option value="trial_balance">Balanza de comprobación</option>
                <option value="income">Estado de resultados</option>
                <option value="balance">Situación financiera (Balance general)</option>
                <option value="cash_flow">Flujo de efectivo</option>
                <option value="equity_changes">Variación de capital</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="structure">Estructura</Label>
              <select id="structure" name="structure" defaultValue={parseAccountingStructure(filters.structure)} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="simple">Simple</option>
                <option value="detailed">Detallado</option>
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="compare_from">Comparar desde</Label><Input id="compare_from" name="compare_from" type="date" defaultValue={filters.compare_from} /></div>
            <div className="space-y-1"><Label htmlFor="compare_to">Comparar hasta</Label><Input id="compare_to" name="compare_to" type="date" defaultValue={filters.compare_to} /></div>
            <div className="sm:col-span-4"><Button type="submit" size="sm">Aplicar filtros</Button></div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Resultados</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            {income.rows.map((row) => <p key={row.label} className="flex justify-between"><span>{row.label}</span><b>{fmtMoney(row.amount, baseCurrency)}</b></p>)}
            {income.structure === "detailed" && income.income.map((row) => <p key={row.account.id} className="flex justify-between text-muted-foreground"><span>{row.account.code} · {row.account.name}</span><span>{fmtMoney(row.amount, baseCurrency)}</span></p>)}
            {income.structure === "detailed" && income.expenses.map((row) => (
              <p key={row.account.id} className="flex justify-between text-muted-foreground">
                <span>
                  {row.account.code} · {row.account.name}
                  {row.classification ? (
                    <span className="block text-xs">
                      {row.classification.label} — {row.classification.explanation}
                    </span>
                  ) : null}
                </span>
                <span>{fmtMoney(row.amount, baseCurrency)}</span>
              </p>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Situación financiera{comparison ? ` (vs ${comparison.periodLabel})` : ""}</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex justify-between"><span>Activo corriente</span><span>{fmtMoney(balance.currentAssetsTotal ?? balance.assets, baseCurrency)}</span></p>
            {(balance.nonCurrentAssetsTotal ?? 0) !== 0 ? (
              <p className="flex justify-between"><span>Activo no corriente</span><span>{fmtMoney(balance.nonCurrentAssetsTotal ?? 0, baseCurrency)}</span></p>
            ) : null}
            <p className="flex justify-between">
              <span>Total activos</span>
              <b>
                {fmtMoney(balance.assets, baseCurrency)}
                {comparison ? ` (var. ${fmtMoney(compareMetric(balance.assets, comparison.balance.assets).delta, baseCurrency)})` : ""}
              </b>
            </p>
            <p className="flex justify-between"><span>Pasivo corriente</span><span>{fmtMoney(balance.currentLiabilitiesTotal ?? balance.liabilities, baseCurrency)}</span></p>
            {(balance.nonCurrentLiabilitiesTotal ?? 0) !== 0 ? (
              <p className="flex justify-between"><span>Pasivo no corriente</span><span>{fmtMoney(balance.nonCurrentLiabilitiesTotal ?? 0, baseCurrency)}</span></p>
            ) : null}
            <p className="flex justify-between">
              <span>Total pasivos</span>
              <b>
                {fmtMoney(balance.liabilities, baseCurrency)}
                {comparison ? ` (var. ${fmtMoney(compareMetric(balance.liabilities, comparison.balance.liabilities).delta, baseCurrency)})` : ""}
              </b>
            </p>
            <p className="flex justify-between"><span>Patrimonio + resultado</span><b>{fmtMoney(balance.equity, baseCurrency)}</b></p>
            {(balance.orderTotal ?? 0) !== 0 ? (
              <p className="flex justify-between text-muted-foreground"><span>Cuentas de orden (informativo)</span><span>{fmtMoney(balance.orderTotal ?? 0, baseCurrency)}</span></p>
            ) : null}
            <p className="flex justify-between border-t pt-2"><span>Resultado incorporado</span><b>{fmtMoney(balance.netIncome, baseCurrency)}</b></p>
            <Badge variant={balance.balanced ? "default" : "destructive"}>{balance.balanced ? "Balanceado" : "Descuadrado"}</Badge>
          </CardContent>
        </Card>
      </div>

      {equityChanges ? (
        <Card>
          <CardHeader><CardTitle>Variación de capital</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="flex justify-between"><span>Patrimonio inicial</span><b>{fmtMoney(equityChanges.openingEquity, baseCurrency)}</b></p>
            <p className="flex justify-between"><span>Resultado neto del período</span><b>{fmtMoney(equityChanges.netIncome, baseCurrency)}</b></p>
            {equityChanges.directMovements.map((row) => (
              <p key={row.account.id} className="flex justify-between text-muted-foreground">
                <span>{row.account.code} · {row.account.name}</span>
                <span>{fmtMoney(row.balance, baseCurrency)}</span>
              </p>
            ))}
            <p className="flex justify-between border-t pt-2"><span>Patrimonio final</span><b>{fmtMoney(equityChanges.closingEquity, baseCurrency)}</b></p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Flujo de efectivo (caja y bancos)</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          {cashFlow.rows.length === 0 ? (
            <p className="text-muted-foreground">Sin movimientos efectivos en cuentas configuradas de caja o bancos para los filtros aplicados.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Categoría</th>
                  <th className="p-2 text-right">Entradas</th>
                  <th className="p-2 text-right">Salidas</th>
                  <th className="p-2 text-right">Flujo neto</th>
                </tr>
              </thead>
              <tbody>
                {cashFlow.rows.map((row) => (
                  <tr key={row.category} className="border-b">
                    <td className="p-2">{row.category}</td>
                    <td className="p-2 text-right">{fmtMoney(row.inflows, baseCurrency)}</td>
                    <td className="p-2 text-right">{fmtMoney(row.outflows, baseCurrency)}</td>
                    <td className="p-2 text-right">{fmtMoney(row.net, baseCurrency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="p-2">Total flujo neto</td>
                  <td className="p-2 text-right">{fmtMoney(cashFlow.totalInflows, baseCurrency)}</td>
                  <td className="p-2 text-right">{fmtMoney(cashFlow.totalOutflows, baseCurrency)}</td>
                  <td className="p-2 text-right">{fmtMoney(cashFlow.netCashFlow, baseCurrency)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Balance de comprobación</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="p-2">Cuenta</th><th className="p-2 text-right">Débito</th><th className="p-2 text-right">Crédito</th><th className="p-2 text-right">Saldo</th></tr></thead>
            <tbody>
              {trial.rows.map((row) => {
                const account = accountsById.get(row.accountId);
                return <tr key={row.accountId} className="border-b"><td className="p-2">{account ? `${account.code} · ${account.name}` : row.accountId}</td><td className="p-2 text-right">{fmtMoney(Number(row.debitCents) / 100, baseCurrency)}</td><td className="p-2 text-right">{fmtMoney(Number(row.creditCents) / 100, baseCurrency)}</td><td className="p-2 text-right">{fmtMoney(Number(row.balanceCents) / 100, baseCurrency)}</td></tr>;
              })}
            </tbody>
            <tfoot><tr className="font-semibold"><td className="p-2">Totales</td><td className="p-2 text-right">{fmtMoney(Number(trial.totalDebitCents) / 100, baseCurrency)}</td><td className="p-2 text-right">{fmtMoney(Number(trial.totalCreditCents) / 100, baseCurrency)}</td><td className="p-2 text-right">{trial.balanced ? "OK" : "Diferencia"}</td></tr></tfoot>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Mayor reciente</CardTitle><p className="text-xs text-muted-foreground">Primeras 100 líneas. Para el saldo acumulado por cuenta usa el <Link className="underline underline-offset-4" href="/accounting/ledger">libro mayor</Link> y el <Link className="underline underline-offset-4" href="/accounting/journal">libro diario</Link>.</p></CardHeader>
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
