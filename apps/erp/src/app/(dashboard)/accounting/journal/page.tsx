import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { entryTotals, fromCents, SOURCE_TYPE_LABELS, sourceLink, sourceTypeLabel } from "@/lib/journal-ledger";
import { fetchJournalPage, JOURNAL_PAGE_SIZE, sourceKey } from "@/lib/journal-query";
import { JournalEntryForm } from "../accounting-client";

type Params = Record<string, string | undefined>;

function href(base: string, params: Params, overrides: Params): string {
  const merged = { ...params, ...overrides };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(merged)) if (value) search.set(key, value);
  const query = search.toString();
  return query ? `${base}?${query}` : base;
}

export default async function JournalPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);
  let journalReadFailed = false;
  const canCreate = permissions.has("accounting.journal");
  const [{ data: profile }, { data: accounts }, journal, orderRow, vehicleRow, reasonsResult] = await Promise.all([
    supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.from("accounting_accounts").select("id, code, name, is_active, is_postable").eq("dealer_id", dealerId).order("code"),
    fetchJournalPage(supabase, dealerId, {
      from: params.from,
      to: params.to,
      sourceType: params.source_type,
      status: params.status || "all",
      accountId: params.account_id,
      orderId: params.order_id,
      vehicleId: params.vehicle_id,
      entryId: params.entry_id
    }, page).catch(() => {
      journalReadFailed = true;
      return { entries: [], total: 0, sources: new Map() };
    }),
    params.order_id ? supabase.from("sale_orders").select("order_no").eq("dealer_id", dealerId).eq("id", params.order_id).maybeSingle() : Promise.resolve({ data: null }),
    params.vehicle_id ? supabase.from("vehicles").select("stock_no, make, model").eq("dealer_id", dealerId).eq("id", params.vehicle_id).maybeSingle() : Promise.resolve({ data: null }),
    canCreate ? supabase.from("journal_reasons").select("name").eq("dealer_id", dealerId).order("name") : Promise.resolve({ data: null })
  ]);
  if (journalReadFailed) {
    return <Card><CardContent className="pt-6"><p role="alert">No se pudo cargar el libro diario. Intenta de nuevo más tarde.</p></CardContent></Card>;
  }
  const currency = profile?.base_currency ?? "DOP";
  const accountsById = new Map((accounts ?? []).map((account) => [account.id as string, account]));
  const totalPages = Math.max(1, Math.ceil(journal.total / JOURNAL_PAGE_SIZE));
  const scopeLabel = orderRow.data
    ? `Venta ${orderRow.data.order_no}`
    : vehicleRow.data
      ? `Vehículo ${[vehicleRow.data.stock_no, vehicleRow.data.make, vehicleRow.data.model].filter(Boolean).join(" · ")}`
      : null;
  const ledgerParams: Params = { from: params.from, to: params.to };

  return (
    <div className="space-y-6">
      <PageHeader title="Libro diario" description="Asientos con su origen y estado. Entra a una cuenta para ver su libro mayor con saldo acumulado." />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href={href("/accounting/ledger", ledgerParams, {})}>Libro mayor</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros</Link></Button>
        <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/journal/export", params, { format: "csv", page: undefined })}>Exportar CSV</a></Button>
        <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/journal/export", params, { format: "pdf", page: undefined })}>Exportar PDF</a></Button>
        <Button asChild variant="outline" size="sm"><a href={href("/api/accounting/journal/export", params, { format: "xlsx", page: undefined })}>Exportar Excel</a></Button>
      </div>

      {canCreate ? (
        <details className="space-y-3">
          <summary className="cursor-pointer font-medium">Nuevo asiento</summary>
          <JournalEntryForm
            accounts={(accounts ?? []).filter((account) => account.is_active && account.is_postable)}
            reasons={(reasonsResult.data ?? []).map((reason) => reason.name)}
            today={new Date().toISOString().slice(0, 10)}
          />
        </details>
      ) : null}

      {scopeLabel ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <span>Mostrando solo los asientos de: <b>{scopeLabel}</b></span>
          <Button asChild variant="ghost" size="sm"><Link href={href("/accounting/journal", params, { order_id: undefined, vehicle_id: undefined, page: undefined })}>Quitar filtro</Link></Button>
        </div>
      ) : null}
      {params.entry_id ? (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <span>Mostrando solo el asiento: <b>{journal.entries[0]?.description ?? params.entry_id}</b></span>
          <Button asChild variant="ghost" size="sm"><Link href={href("/accounting/journal", params, { entry_id: undefined, page: undefined })}>Quitar filtro de asiento</Link></Button>
        </div>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 sm:grid-cols-4">
            {params.order_id ? <input type="hidden" name="order_id" value={params.order_id} /> : null}
            {params.vehicle_id ? <input type="hidden" name="vehicle_id" value={params.vehicle_id} /> : null}
            {params.entry_id ? <input type="hidden" name="entry_id" value={params.entry_id} /> : null}
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={params.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={params.to} /></div>
            <div className="space-y-1">
              <Label htmlFor="source_type">Origen</Label>
              <select id="source_type" name="source_type" defaultValue={params.source_type ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {Object.entries(SOURCE_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="account_id">Cuenta</Label>
              <select id="account_id" name="account_id" defaultValue={params.account_id ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todas</option>
                {(accounts ?? []).map((account) => <option key={account.id} value={account.id}>{account.code} · {account.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="status">Estado</Label>
              <select id="status" name="status" defaultValue={params.status || "all"} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="all">Todos</option>
                <option value="draft">Borrador</option>
                <option value="posted">Contabilizado</option>
                <option value="reversed">Reversado</option>
              </select>
            </div>
            <div className="sm:col-span-4"><Button type="submit" size="sm">Aplicar filtros</Button></div>
          </form>
        </CardContent>
      </Card>

      <div className="space-y-3">
        {journal.entries.length === 0 ? (
          <p className="rounded-lg border p-4 text-sm text-muted-foreground">No hay asientos para los filtros elegidos.</p>
        ) : null}
        {journal.entries.map((entry) => {
          const totals = entryTotals(entry.lines);
          const link = sourceLink(journal.sources.get(sourceKey(entry.sourceType, entry.sourceId)));
          return (
            <Card key={entry.id}>
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                  <span>{fmtDate(entry.entryDate)} · {entry.description}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs font-normal">
                     <Badge variant="outline">{sourceTypeLabel(entry.sourceType)}</Badge>
                     <Badge variant={entry.status === "reversed" ? "destructive" : entry.status === "draft" ? "secondary" : "default"}>
                       {entry.status === "reversed" ? "Reversado" : entry.status === "draft" ? "Borrador" : "Contabilizado"}
                     </Badge>
                    {link ? <Link className="underline underline-offset-4" href={link.href}>{link.label}</Link> : null}
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left"><th className="p-2">Cuenta</th><th className="p-2 text-right">Débito</th><th className="p-2 text-right">Crédito</th></tr></thead>
                  <tbody>
                    {entry.lines.map((line) => {
                      const account = accountsById.get(line.accountId);
                      return (
                        <tr key={line.id} className="border-b">
                          <td className="p-2">
                            {account
                              ? <Link className="underline-offset-4 hover:underline" href={href("/accounting/ledger", ledgerParams, { account_id: line.accountId })}>{account.code} · {account.name}</Link>
                              : line.accountId}
                          </td>
                          <td className="p-2 text-right">{line.debitCents > 0 ? fmtMoneyDecimal(fromCents(line.debitCents), currency) : ""}</td>
                          <td className="p-2 text-right">{line.creditCents > 0 ? fmtMoneyDecimal(fromCents(line.creditCents), currency) : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="font-semibold">
                      <td className="p-2">Totales <Badge variant={totals.balanced ? "default" : "destructive"}>{totals.balanced ? "Cuadra" : "Descuadrado"}</Badge></td>
                      <td className="p-2 text-right">{fmtMoneyDecimal(fromCents(totals.debitCents), currency)}</td>
                      <td className="p-2 text-right">{fmtMoneyDecimal(fromCents(totals.creditCents), currency)}</td>
                    </tr>
                  </tfoot>
                </table>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <nav aria-label="Paginación" className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Página {page} de {totalPages} · {journal.total} asientos</span>
        <span className="flex gap-2">
          {page > 1 ? <Button asChild variant="outline" size="sm"><Link href={href("/accounting/journal", params, { page: String(page - 1) })}>Anterior</Link></Button> : null}
          {page < totalPages ? <Button asChild variant="outline" size="sm"><Link href={href("/accounting/journal", params, { page: String(page + 1) })}>Siguiente</Link></Button> : null}
        </span>
      </nav>
    </div>
  );
}
