import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { buildLedger, fromCents, normalSide, openingBalance, sourceLink, sourceTypeLabel, type Ledger, type LedgerRow, type ResolvedSource } from "@/lib/journal-ledger";
import { fetchGeneralLedgerAllAccounts, fetchLedgerData, resolveSources, sourceKey, type GeneralLedgerAccountBlock } from "@/lib/journal-query";

const PAGE_SIZE = 100;
const TYPE_LABELS: Record<string, string> = { asset: "Activo", liability: "Pasivo", equity: "Patrimonio", income: "Ingreso", expense: "Gasto" };

function href(base: string, params: Record<string, string | undefined>, overrides: Record<string, string | undefined>): string {
  const merged = { ...params, ...overrides };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value) search.set(key, value);
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}

export default async function LedgerPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: profile }, { data: accounts }] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("accounting_accounts").select("id, code, name, type").eq("dealer_id", dealerId).order("code")
  ]);
  const currency = profile?.base_currency ?? "DOP";
  const isAllAccounts = params.account_id === "all";
  const account = !isAllAccounts ? (accounts ?? []).find((item) => item.id === params.account_id) : undefined;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  let ledger: Ledger | null = null;
  let sources = new Map<string, ResolvedSource>();
  let rows: LedgerRow[] = [];
  let totalRows = 0;
  let totalPages = 1;
  let sourceOfLine = new Map<string, { sourceType: string | null; sourceId: string | null }>();
  let allBlocks: GeneralLedgerAccountBlock[] = [];

  if (isAllAccounts) {
    const allData = await fetchGeneralLedgerAllAccounts(supabase, dealerId, { from: params.from, to: params.to });
    allBlocks = allData.accounts;
    sources = allData.sources;
  } else if (account) {
    const data = await fetchLedgerData(supabase, dealerId, account.id as string, { from: params.from, to: params.to });
    ledger = buildLedger(account.type as string, openingBalance(account.type as string, data.priorDebitCents, data.priorCreditCents), data.lines);
    totalRows = ledger.rows.length;
    totalPages = Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
    const safePage = Math.min(page, totalPages);
    const start = (safePage - 1) * PAGE_SIZE;
    rows = ledger.rows.slice(start, start + PAGE_SIZE);
    const shown = new Set(rows.map((row) => row.lineId));
    sourceOfLine = new Map(data.lines.filter((line) => shown.has(line.lineId)).map((line) => [line.lineId, { sourceType: line.sourceType, sourceId: line.sourceId }]));
    sources = await resolveSources(supabase, dealerId, [...sourceOfLine.values()]);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Libro mayor" description="Movimientos de una cuenta o de todas las cuentas con saldo inicial y saldo acumulado." />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/journal">Libro diario</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros</Link></Button>
        {isAllAccounts || account ? (
          <>
            <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/ledger/export", params, { format: "csv", page: undefined })}>Exportar CSV</a></Button>
            <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/ledger/export", params, { format: "pdf", page: undefined })}>Exportar PDF</a></Button>
            <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/ledger/export", params, { format: "xlsx", page: undefined })}>Exportar Excel</a></Button>
          </>
        ) : null}
      </div>

      <Card>
        <CardHeader><CardTitle>Cuenta y período</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1 sm:col-span-2">
              <Label htmlFor="account_id">Cuenta</Label>
              <select id="account_id" name="account_id" required defaultValue={params.account_id ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="" disabled>Selecciona una cuenta</option>
                <option value="all">Todas las cuentas (Mayor general)</option>
                {(accounts ?? []).map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}</option>)}
              </select>
            </div>
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={params.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={params.to} /></div>
            <div className="sm:col-span-4"><Button type="submit" size="sm">Ver mayor</Button></div>
          </form>
        </CardContent>
      </Card>

      {!isAllAccounts && !account ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">Selecciona una cuenta o «Todas las cuentas (Mayor general)» para ver el libro mayor.</p>
      ) : isAllAccounts ? (
        allBlocks.length === 0 ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">No hay cuentas con saldo o movimientos para el período seleccionado.</p>
        ) : (
          <div className="space-y-4">
            {allBlocks.map((block) => (
              <Card key={block.account.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                    <span>{block.account.code} · {block.account.name}</span>
                    <span className="flex items-center gap-2 text-xs font-normal">
                      <Badge variant="outline">Inicial: {fmtMoneyDecimal(fromCents(block.ledger.openingCents), currency)}</Badge>
                      <Badge variant="default">Final: {fmtMoneyDecimal(fromCents(block.ledger.closingCents), currency)}</Badge>
                    </span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="p-2">Fecha</th><th className="p-2">Descripción</th><th className="p-2">Origen</th>
                        <th className="p-2 text-right">Débito</th><th className="p-2 text-right">Crédito</th><th className="p-2 text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {block.ledger.rows.map((row) => {
                        const origin = block.sourceByLine.get(row.lineId);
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
                      {block.ledger.rows.length === 0 ? <tr><td className="p-2 text-muted-foreground" colSpan={6}>Sin movimientos en el período (solo saldo inicial).</td></tr> : null}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : account && ledger ? (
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
            {totalPages > 1 ? (
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Mostrando página {Math.min(page, totalPages)} de {totalPages} ({totalRows} movimientos)</span>
                <div className="flex gap-2">
                  {page > 1 ? <Link className="underline underline-offset-4" href={href("/accounting/ledger", params, { page: String(page - 1) })}>Anterior</Link> : null}
                  {page < totalPages ? <Link className="underline underline-offset-4" href={href("/accounting/ledger", params, { page: String(page + 1) })}>Siguiente</Link> : null}
                </div>
              </div>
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
