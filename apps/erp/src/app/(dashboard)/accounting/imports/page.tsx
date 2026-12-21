import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { AccountingAuxiliaryImportForm, AccountingOpeningImportForm } from "./import-forms";

export default async function AccountingImportsPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  if (!(permissions.has("accounting.catalog") || permissions.has("accounting.opening"))) {
    return (
      <div className="space-y-6">
        <PageHeader title="Importaciones contables" description="Tu rol solo permite consultar la contabilidad; las importaciones las hace el equipo de finanzas." />
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
      </div>
    );
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const [{ data: accounts }, { data: periods }, { data: openingEntries }] = await Promise.all([
    supabase.from("accounting_accounts").select("id, code, is_active, is_postable").eq("dealer_id", dealerId).order("code"),
    supabase.from("accounting_periods").select("id, name, ends_on").eq("dealer_id", dealerId).eq("status", "open").order("starts_on", { ascending: false }),
    supabase
      .from("journal_entries")
      .select("id, entry_no, entry_date, status")
      .eq("dealer_id", dealerId)
      .in("source_type", ["opening", "opening_import"])
      .is("reversal_of", null)
      .order("created_at", { ascending: false })
      .limit(5)
  ]);

  const activeOpening = (openingEntries ?? []).find((entry) => entry.status !== "reversed");
  const reversedOpening = !activeOpening ? (openingEntries ?? []).find((entry) => entry.status === "reversed") : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Importaciones contables" description="CSV con vista previa y validación repetida en servidor; cada importación queda separada por dealer." />
      <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
      {activeOpening ? (
        <div role="status" className="rounded-lg border bg-muted/30 p-3 text-sm">
          Apertura contable activa: <Link className="underline underline-offset-4" href={`/accounting/journal?entry_id=${activeOpening.id}`}>Asiento #{activeOpening.entry_no} ({activeOpening.entry_date})</Link>. Si necesitas reemplazarla, reversa primero ese asiento desde el diario.
        </div>
      ) : reversedOpening ? (
        <div role="status" className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          La apertura anterior (#{reversedOpening.entry_no}) fue reversada. Puedes importar una nueva apertura contable ahora.
        </div>
      ) : null}
      <AccountingOpeningImportForm accounts={accounts ?? []} />
      <AccountingAuxiliaryImportForm periods={periods ?? []} />
    </div>
  );
}
