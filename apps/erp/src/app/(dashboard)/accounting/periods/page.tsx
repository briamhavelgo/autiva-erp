import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { canEditModule, canViewModule } from "@/lib/permissions";
import { PeriodsClient } from "./periods-client";

export default async function AccountingPeriodsPage() {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: periods }, { data: equityAccounts }, { data: activeProfile }, { data: costCenters }] = await Promise.all([
    supabase
      .from("accounting_periods")
      .select("id, name, starts_on, ends_on, status, is_adjustment, closed_at, close_reason, reopen_reason, scheduled_open_on, scheduled_close_on")
      .eq("dealer_id", dealerId)
      .order("starts_on", { ascending: false })
      .order("is_adjustment", { ascending: false }),
    supabase
      .from("accounting_accounts")
      .select("id, code, name")
      .eq("dealer_id", dealerId)
      .eq("type", "equity")
      .eq("is_active", true)
      .eq("is_postable", true)
      .order("code"),
    supabase
      .from("dealer_accounting_profiles")
      .select("fiscal_year_start_month, base_currency, default_result_account_id")
      .eq("dealer_id", dealerId)
      .eq("status", "active")
      .maybeSingle(),
    supabase
      .from("cost_centers")
      .select("id, name, budget, currency, is_active")
      .eq("dealer_id", dealerId)
      .order("name")
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Períodos contables y cierre anual"
        description="Genera los 12 períodos del año fiscal, configura períodos de ajuste, ejecuta el cierre anual en DOP y administra centros de costo."
      />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reconciliation">Conciliación auxiliar</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros</Link></Button>
      </div>
      <PeriodsClient
        periods={periods ?? []}
        equityAccounts={equityAccounts ?? []}
        costCenters={costCenters ?? []}
        fiscalYearStartMonth={activeProfile?.fiscal_year_start_month ?? 1}
        baseCurrency={activeProfile?.base_currency ?? "DOP"}
        defaultResultAccountId={activeProfile?.default_result_account_id ?? null}
        canEdit={canEditModule(session.profile.role, "finance")}
      />
    </div>
  );
}
