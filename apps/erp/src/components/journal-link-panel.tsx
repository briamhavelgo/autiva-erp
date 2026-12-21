import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { fmtDate, fmtMoneyDecimal } from "@/lib/format";
import { entryTotals, fromCents, sourceTypeLabel } from "@/lib/journal-ledger";
import { fetchJournalPage } from "@/lib/journal-query";

/**
 * Asientos contables de una venta o de un vehículo, con acceso al libro diario y mayor.
 * Solo se muestra a quienes pueden ver Finanzas y cuando ya hay asientos contabilizados.
 */
export async function JournalLinkPanel({ orderId, vehicleId }: { orderId?: string; vehicleId?: string }) {
  if (!orderId && !vehicleId) return null;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) return null;
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  let journal: Awaited<ReturnType<typeof fetchJournalPage>>;
  try {
    journal = await fetchJournalPage(supabase, dealerId, { orderId, vehicleId }, 1);
  } catch {
    return null;
  }
  if (journal.total === 0) return null;

  const { data: profile } = await supabase.from("dealer_accounting_profiles").select("base_currency").eq("dealer_id", dealerId).eq("status", "active").maybeSingle();
  const currency = profile?.base_currency ?? "DOP";
  const query = orderId ? `order_id=${orderId}` : `vehicle_id=${vehicleId}`;

  return (
    <Card>
      <CardHeader><CardTitle>Asientos contables</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <ul className="divide-y rounded-md border">
          {journal.entries.slice(0, 6).map((entry) => {
            const totals = entryTotals(entry.lines);
            return (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>{fmtDate(entry.entryDate)} · {entry.description}</span>
                <span className="flex items-center gap-2 text-xs">
                  <Badge variant="outline">{sourceTypeLabel(entry.sourceType)}</Badge>
                  {entry.status === "reversed" ? <Badge variant="destructive">Reversado</Badge> : null}
                  <b>{fmtMoneyDecimal(fromCents(totals.debitCents), currency)}</b>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{journal.total} {journal.total === 1 ? "asiento" : "asientos"} contabilizados{journal.total > 6 ? " (se muestran los 6 más recientes)" : ""}.</span>
          <span className="flex gap-3">
            <Link className="underline underline-offset-4" href={`/accounting/journal?${query}`}>Ver libro diario</Link>
            <Link className="underline underline-offset-4" href="/accounting/ledger">Libro mayor</Link>
          </span>
        </p>
      </CardContent>
    </Card>
  );
}
