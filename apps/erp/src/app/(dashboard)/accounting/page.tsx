import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Button } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { AccountingClient } from "./accounting-client";

export default async function AccountingPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: accounts }, { data: periods }, { data: entries }, { data: postingRules }, { data: accountingEvents }, { data: activeProfile }, { data: reconciliationRows }, { data: journalReasons }, { count: failedAccountingEventsCount }] = await Promise.all([
    supabase.from("accounting_accounts").select("id, code, name, type, group_key, parent_id, is_active, is_postable, is_current, cash_flow_category").eq("dealer_id", dealerId).order("code"),
    supabase.from("accounting_periods").select("id, name, starts_on, ends_on, status").eq("dealer_id", dealerId).order("starts_on", { ascending: false }),
    supabase
      .from("journal_entries")
      .select("id, entry_no, entry_date, description, reason, document_number, created_by, status, reversal_of, source_type, vehicle_id, invoice_id, customer_id, sale_order_id, invoices!journal_entries_invoice_fkey(invoice_no, ncf), customers!journal_entries_customer_fkey(full_name)")
      .eq("dealer_id", dealerId)
      .order("entry_no", { ascending: false })
      .limit(100),
    supabase.from("accounting_posting_rules").select("id, event_type, role, side, account_id").eq("dealer_id", dealerId).order("event_type").order("role"),
    supabase.from("accounting_event_outbox").select("id, event_type, source_type, source_id, status, attempts, created_at").eq("dealer_id", dealerId).order("created_at", { ascending: false }).limit(50),
    supabase.from("dealer_accounting_profiles").select("version, framework_name, effective_from").eq("dealer_id", dealerId).eq("status", "active").maybeSingle(),
    supabase.rpc("get_accounting_event_reconciliation", {}),
    supabase.from("journal_reasons").select("name").eq("dealer_id", dealerId).order("name"),
    supabase.from("accounting_event_outbox").select("id", { count: "exact", head: true }).eq("dealer_id", dealerId).eq("status", "failed")
  ]);

  const entryIds = (entries ?? []).map((entry) => entry.id);
  const createdByIds = [...new Set((entries ?? []).map((entry) => entry.created_by).filter((id): id is string => Boolean(id)))];
  const vehicleIds = [...new Set((entries ?? []).map((entry) => entry.vehicle_id).filter((id): id is string => Boolean(id)))];
  const [{ data: lines }, { data: vehicles }, { data: people }] = await Promise.all([
    entryIds.length
      ? supabase
        .from("journal_lines")
        .select("entry_id, account_id, debit, credit, currency, exchange_rate, memo, accounting_accounts!journal_lines_account_fkey(code, name)")
        .eq("dealer_id", dealerId)
        .in("entry_id", entryIds)
      : Promise.resolve({ data: [] }),
    vehicleIds.length
      ? createSupabaseAdminClient()
        .from("vehicles")
        .select("id, vin, make, model, year")
        .eq("dealer_id", dealerId)
        .in("id", vehicleIds)
      : Promise.resolve({ data: [] }),
    createdByIds.length
      ? supabase.from("profiles").select("id, full_name").eq("dealer_id", dealerId).in("id", createdByIds)
      : Promise.resolve({ data: [] })
  ]);
  const vehicleById = new Map((vehicles ?? []).map((v) => [v.id, v]));
  const personById = new Map((people ?? []).map((person) => [person.id, person.full_name || "Usuario"]));

  const linesByEntry = new Map<string, { account_id: string; debit: number; credit: number; currency: string; exchange_rate: number | null; memo: string | null; code: string; name: string }[]>();
  for (const line of lines ?? []) {
    const account = Array.isArray(line.accounting_accounts) ? line.accounting_accounts[0] : line.accounting_accounts;
    const list = linesByEntry.get(line.entry_id) ?? [];
    list.push({
      account_id: line.account_id,
      debit: Number(line.debit),
      credit: Number(line.credit),
      currency: line.currency,
      exchange_rate: line.exchange_rate === null ? null : Number(line.exchange_rate),
      memo: line.memo,
      code: account?.code ?? "",
      name: account?.name ?? ""
    });
    linesByEntry.set(line.entry_id, list);
  }

  return (
    <div>
      <PageHeader title="Contabilidad" description="Catálogo de cuentas, períodos y asientos de doble partida" />
      {!activeProfile ? (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">Contabilidad bloqueada</p>
          <p className="text-muted-foreground">Configura y activa el perfil contable del dealer antes de contabilizar o cerrar períodos.</p>
          <Button asChild size="sm" variant="outline" className="mt-2"><Link href="/accounting/settings">Configurar contabilidad</Link></Button>
        </div>
      ) : (
        <p className="mb-4 text-xs text-muted-foreground">Perfil activo: v{activeProfile.version} · {activeProfile.framework_name} · vigente desde {activeProfile.effective_from ?? "—"}</p>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm"><Link href="/accounting/settings">Configuración contable</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/periods">Períodos y cierre anual</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/catalog">{permissions.has("accounting.catalog") ? "Importar catálogo contable" : "Catálogo contable"}</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/concepts">Conceptos contables</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/vehicle-cost-types">Tipos de costo</Link></Button>
        {permissions.has("accounting.catalog") || permissions.has("accounting.opening") ? (
          <Button asChild variant="outline" size="sm"><Link href="/accounting/imports">Importar apertura y auxiliares</Link></Button>
        ) : null}
        <Button asChild variant="outline" size="sm"><Link href="/accounting/journal">Libro diario</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/ledger">Libro mayor</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reports">Estados financieros</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/reconciliation">Conciliación</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/bank-reconciliation">Conciliación bancaria</Link></Button>
        <Button asChild variant="outline" size="sm"><Link href="/accounting/petty-cash">Caja chica</Link></Button>
      </div>
      <AccountingClient
        accounts={(accounts ?? []).map((account) => ({
          id: account.id,
          code: account.code,
          name: account.name,
          type: account.type,
          group_key: account.group_key,
          parent_id: account.parent_id,
          is_active: account.is_active,
          is_postable: account.is_postable,
          is_current: account.is_current,
          cash_flow_category: account.cash_flow_category
        }))}
        periods={periods ?? []}
        postingRules={postingRules ?? []}
        accountingEvents={accountingEvents ?? []}
        failedAccountingEventsCount={failedAccountingEventsCount}
        reasons={(journalReasons ?? []).map((reason) => reason.name)}
        reconciliationRows={(reconciliationRows ?? []).slice(0, 50)}
        entries={(entries ?? []).map((entry) => {
          const vehicle = entry.vehicle_id ? vehicleById.get(entry.vehicle_id) ?? null : null;
          const invoice = Array.isArray(entry.invoices) ? entry.invoices[0] : entry.invoices;
          const customer = Array.isArray(entry.customers) ? entry.customers[0] : entry.customers;
          return {
            id: entry.id,
            entry_no: entry.entry_no,
            entry_date: entry.entry_date,
            description: entry.description,
            reason: entry.reason,
            document_number: entry.document_number,
            created_by_name: entry.created_by ? personById.get(entry.created_by) ?? null : null,
            status: entry.status,
            reversal_of: entry.reversal_of,
            source_type: entry.source_type,
            vehicle_label: vehicle ? `${vehicle.make} ${vehicle.model} ${vehicle.year} (${vehicle.vin})` : null,
            invoice_label: invoice ? `${invoice.invoice_no}${invoice.ncf ? ` · ${invoice.ncf}` : ""}` : null,
            customer_label: customer ? customer.full_name : null,
            lines: linesByEntry.get(entry.id) ?? []
          };
        })}
      />
    </div>
  );
}
