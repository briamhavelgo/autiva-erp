import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { canEditModule, canViewModule } from "@/lib/permissions";
import { AccountingAuxiliaryImportForm, AccountingOpeningImportForm } from "./import-forms";

export default async function AccountingImportsPage() {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  if (!canEditModule(session.profile.role, "finance")) {
    return (
      <div className="space-y-6">
        <PageHeader title="Importaciones contables" description="Tu rol solo permite consultar la contabilidad; las importaciones las hace el equipo de finanzas." />
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
      </div>
    );
  }
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const [{ data: accounts }, { data: periods }] = await Promise.all([
    supabase.from("accounting_accounts").select("id, code, is_active, is_postable").eq("dealer_id", dealerId).order("code"),
    supabase.from("accounting_periods").select("id, name, ends_on").eq("dealer_id", dealerId).eq("status", "open").order("starts_on", { ascending: false })
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Importaciones contables" description="CSV con vista previa y validación repetida en servidor; cada importación queda separada por dealer." />
      <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
      <AccountingOpeningImportForm accounts={accounts ?? []} />
      <AccountingAuxiliaryImportForm periods={periods ?? []} />
    </div>
  );
}
