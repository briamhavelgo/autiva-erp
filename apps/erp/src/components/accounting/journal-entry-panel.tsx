import type { ReactNode } from "react";
import { getPermissions } from "@/lib/user-permissions";
import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { RetryAccountingEventButton } from "@/components/accounting/retry-accounting-event-button";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { entryTotals, fromCents, SOURCE_TYPE_LABELS } from "@/lib/journal-ledger";
import { accountingFailureMessage, fetchJournalEntriesForSources } from "@/lib/journal-query";

const EVENT_LABELS: Record<string, string> = {
  sale_cash: "Venta al contado",
  sale_credit: "Venta a crédito",
  consignment_sale: "Venta en consignación",
  consignment_settlement_payment: "Pago a propietario de consignación",
  source_reversal: "Reverso",
  cost_of_sale: "Costo de venta",
  payment_collection: "Cobro",
  payment_supplier: "Pago a suplidor",
  commission_accrued: "Comisión causada",
  commission_paid: "Comisión pagada",
  vehicle_cost_capitalized: "Costo capitalizado de vehículo",
  vehicle_cost_expensed: "Costo directo de vehículo",
  trade_in_received: "Permuta recibida"
};

const VALID_EVENT_STATUSES = new Set(["pending", "processed", "failed", "superseded"]);

export async function JournalEntryPanel({
  sources,
  journalHref
}: {
  sources: Array<{ sourceType: string; sourceId: string }>;
  journalHref: string;
}): Promise<ReactNode> {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) return null;

  const validSources = (Array.isArray(sources) ? sources : []).filter((source): source is { sourceType: string; sourceId: string } =>
    Boolean(source) && typeof source.sourceType === "string" &&
    Object.hasOwn(SOURCE_TYPE_LABELS, source.sourceType) &&
    typeof source.sourceId === "string" && Boolean(source.sourceId.trim())
  );
  if (validSources.length === 0) return null;

  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  let rows: Awaited<ReturnType<typeof fetchJournalEntriesForSources>>;
  try {
    rows = await fetchJournalEntriesForSources(supabase, dealerId, validSources);
  } catch {
    return (
      <Card>
        <CardHeader><CardTitle>Asiento contable</CardTitle></CardHeader>
        <CardContent><p role="status">No se pudo consultar la información contable en este momento.</p></CardContent>
      </Card>
    );
  }
  const { data: profile } = await supabase.from("dealer_accounting_profiles")
    .select("base_currency")
    .eq("dealer_id", dealerId)
    .eq("status", "active")
    .maybeSingle();
  const currency = profile?.base_currency ?? "DOP";
  const sourceRows = validSources.flatMap((source, sourceIndex) => {
    const row = rows[sourceIndex];
    if (!row) return [];
    const entries = row.entries.filter((entry) =>
      Boolean(entry) && typeof entry.id === "string" && Boolean(entry.id) &&
      (entry.id === row.reversalOf ||
        (entry.sourceType === source.sourceType && entry.sourceId === source.sourceId))
    );
    const events = row.events.filter((event) =>
      Boolean(event) && typeof event.id === "string" && Boolean(event.id) &&
      VALID_EVENT_STATUSES.has(event.status) && typeof event.eventType === "string" && Boolean(event.eventType)
    );
    return entries.length || events.length
      ? [{ source, row, entries, events, hasReversalEntry: entries.some((entry) => entry.id === row.reversalOf) }]
      : [];
  });

  return (
    <Card>
      <CardHeader><CardTitle>Asiento contable</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        {sourceRows.length === 0 ? <p role="status">No hay asiento contable registrado</p> : sourceRows.map(({ source, row, entries, events, hasReversalEntry }) => {
          return (
            <section key={`${source.sourceType}:${source.sourceId}`} className="space-y-3">
              {events.map((event) => (
                <div key={event.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{EVENT_LABELS[event.eventType] ?? "Evento contable"}</span>
                  {event.status === "pending" ? <Badge variant="outline">Pendiente de contabilizar</Badge> : null}
                  {event.status === "failed" ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="destructive">No se pudo contabilizar</Badge>
                      <span>{accountingFailureMessage(event.failureReason ?? "unknown")}</span>
                      {permissions.has("accounting.event_recovery") ? <RetryAccountingEventButton eventId={event.id} sourceType={source.sourceType} sourceId={source.sourceId} /> : null}
                    </div>
                  ) : null}
                  {event.status === "processed" ? (
                    event.eventType === "source_reversal"
                      ? <Badge variant="outline">{hasReversalEntry ? "Reverso contabilizado" : "Sin asiento que reversar"}</Badge>
                      : <Badge variant="outline">Contabilizado</Badge>
                  ) : null}
                  {event.status === "superseded" ? <Badge variant="outline">Reemplazado por factura</Badge> : null}
                </div>
              ))}
              {entries.map((entry) => {
                const totals = entryTotals(entry.lines);
                const [baseHref, query = ""] = journalHref.split("?", 2);
                const params = new URLSearchParams(query);
                params.set("entry_id", entry.id);
                const entryLink = `${baseHref}?${params.toString()}`;
                return (
                  <article key={entry.id} className="space-y-2 rounded-md border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">#{entry.entryNo} · {fmtDate(entry.entryDate)} · {entry.description}</span>
                      <div className="flex items-center gap-2">
                        {entry.id === row.reversalOf
                          ? <Badge variant="outline">Reverso</Badge>
                          : entry.status === "reversed" ? <Badge variant="destructive">Reversado</Badge> : null}
                        <Link className="underline underline-offset-4" href={entryLink}>Ver en libro diario</Link>
                      </div>
                    </div>
                    <ul className="divide-y">
                      {entry.lines.map((line) => (
                        <li key={line.id} className="flex flex-wrap justify-between gap-2 py-1">
                          <span>{line.accountCode ? `${line.accountCode} · ` : ""}{line.accountName ?? line.accountId}{line.memo ? ` · ${line.memo}` : ""}</span>
                          <span>{line.debitCents > 0 ? <>Débito {fmtMoneyDecimal(fromCents(line.originalDebitCents), line.currency)} {line.currency} · Base {fmtMoneyDecimal(fromCents(line.debitCents), currency)}</> : null}
                            {line.debitCents > 0 && line.creditCents > 0 ? " · " : null}
                            {line.creditCents > 0 ? <>Crédito {fmtMoneyDecimal(fromCents(line.originalCreditCents), line.currency)} {line.currency} · Base {fmtMoneyDecimal(fromCents(line.creditCents), currency)}</> : null}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="flex flex-wrap justify-end gap-4 border-t pt-2 font-medium">
                      <span>Total débitos: {fmtMoneyDecimal(fromCents(totals.debitCents), currency)}</span>
                      <span>Total créditos: {fmtMoneyDecimal(fromCents(totals.creditCents), currency)}</span>
                    </div>
                  </article>
                );
              })}
            </section>
          );
        })}
      </CardContent>
    </Card>
  );
}
