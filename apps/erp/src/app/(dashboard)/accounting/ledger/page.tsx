import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { canViewModule } from "@/lib/permissions";
import { buildLedger, fromCents, normalSide, openingBalance, sourceLink, sourceTypeLabel, type Ledger, type LedgerRow, type ResolvedSource } from "@/lib/journal-ledger";
import { fetchLedgerData, resolveSources, sourceKey } from "@/lib/journal-query";

const MAX_ROWS = 500;
const TYPE_LABELS: Record<string, string> = { asset: "Activo", liability: "Pasivo", equity: "Patrimonio", income: "Ingreso", expense: "Gasto" };

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: profile }, { data: accounts }] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("accounting_accounts").select("id, code, name, type").eq("dealer_id", dealerId).order("code")
  ]);
  const currency = profile?.base_currency ?? "DOP";
  const account = (accounts ?? []).find((item) => item.id === params.account_id);

  let ledger: Ledger | null = null;
  let sources = new Map<string, ResolvedSource>();
  let rows: LedgerRow[] = [];
  let sourceOfLine = new Map<string, { sourceType: string | null; sourceId: string | null }>();
  if (account) {
    const data = await fetchLedgerData(supabase, dealerId, account.id as string, { from: params.from, to: params.to });
    ledger = buildLedger(account.type as string, openingBalance(account.type as string, data.priorDebitCents, data.priorCreditCents), data.lines);
    rows = ledger.rows.slice(-MAX_ROWS);
    const shown = new Set(rows.map((row) => row.lineId));
    sourceOfLine = new Map(data.lines.filter((line) => shown.has(line.lineId)).map((line) => [line.lineId, { sourceType: line.sourceType, sourceId: line.sourceId }]));
    sources = await resolveSources(supabase, dealerId, [...sourceOfLine.values()]);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Libro mayor" description="Movimientos de una cuenta con saldo inicial y saldo acumulado." />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/journal">Libro diario</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros</Link></Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Cuenta y período</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="account_id">Cuenta</Label>
              <select id="account_id" name="account_id" required defaultValue={params.account_id ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="" disabled>Selecciona una cuenta</option>
                {(accounts ?? []).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={params.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={params.to} /></div>
            <div className="sm:col-span-4"><Button type="submit" size="sm">Ver mayor</Button></div>
          </form>
        </CardContent>
      </Card>

      {!account ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">Selecciona una cuenta para ver su libro mayor.</p>
      ) : ledger ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span>{account.code} · {account.name}</span>
              <span className="flex items-center gap-2 text-xs font-normal">
                <Badge variant="outline">Tipo: {TYPE_LABELS[account.type as string] ?? account.type}</Badge>
                <span className="text-muted-foreground">Saldo del lado {normalSide(account.type as string) === "debit" ? "deudor" : "acreedor"}</span>
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 overflow-x-auto">
            <p className="flex justify-between text-sm"><span>Saldo inicial{params.from ? ` al ${fmtDate(params.from)}` : ""}</span><b>{fmtMoneyDecimal(fromCents(ledger.openingCents), currency)}</b></p>
            {ledger.rows.length > rows.length ? (
              <p role="status" className="text-xs text-amber-700">Mostrando los últimos {rows.length} de {ledger.rows.length} movimientos; los saldos incluyen todos. Acota las fechas para ver el resto.</p>
            ) : null}
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Fecha</th><th className="p-2">Descripción</th><th className="p-2">Origen</th>
                  <th className="p-2 text-right">Débito</th><th className="p-2 text-right">Crédito</th><th className="p-2 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const origin = sourceOfLine.get(row.lineId);
                  const link = sourceLink(sources.get(sourceKey(origin?.sourceType ?? null, origin?.sourceId ?? null)));
                  return (
                    <tr key={row.lineId} className="border-b">
                      <td className="p-2 whitespace-nowrap">{fmtDate(row.entryDate)}</td>
                      <td className="p-2">{row.description}</td>
                      <td className="p-2">
                        <span className="text-xs text-muted-foreground">{sourceTypeLabel(origin?.sourceType ?? null)}</span>
                        {link ? <> · <Link className="underline underline-offset-4" href={link.href}>{link.label}</Link></> : null}
                      </td>
                      <td className="p-2 text-right">{row.debitCents > 0 ? fmtMoneyDecimal(fromCents(row.debitCents), currency) : ""}</td>
                      <td className="p-2 text-right">{row.creditCents > 0 ? fmtMoneyDecimal(fromCents(row.creditCents), currency) : ""}</td>
                      <td className="p-2 text-right font-medium">{fmtMoneyDecimal(fromCents(row.balanceCents), currency)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 ? <tr><td className="p-2 text-muted-foreground" colSpan={6}>Esta cuenta no tiene movimientos en el período.</td></tr> : null}
              </tbody>
              <tfoot>
                <tr className="font-semibold">
                  <td className="p-2" colSpan={3}>Totales del período</td>
                  <td className="p-2 text-right">{fmtMoneyDecimal(fromCents(ledger.totalDebitCents), currency)}</td>
                  <td className="p-2 text-right">{fmtMoneyDecimal(fromCents(ledger.totalCreditCents), currency)}</td>
                  <td className="p-2 text-right">{fmtMoneyDecimal(fromCents(ledger.closingCents), currency)}</td>
                </tr>
              </tfoot>
            </table>
            <p className="flex justify-between text-sm"><span>Saldo final{params.to ? ` al ${fmtDate(params.to)}` : ""}</span><b>{fmtMoneyDecimal(fromCents(ledger.closingCents), currency)}</b></p>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
