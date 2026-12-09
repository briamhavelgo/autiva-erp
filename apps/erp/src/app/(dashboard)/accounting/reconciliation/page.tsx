import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney } from "@/lib/format";
import { ACCOUNTING_CONTROL_ROLES, reconcileAuxiliaryControls } from "@/lib/accounting-reconciliation";
import { canViewModule } from "@/lib/permissions";

const ROLE_LABELS: Record<(typeof ACCOUNTING_CONTROL_ROLES)[number], string> = {
  accounts_receivable: "Cuentas por cobrar",
  accounts_payable: "Cuentas por pagar",
  cash: "Caja",
  bank: "Bancos",
  inventory: "Inventario propio"
};

export default async function AccountingReconciliationPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const filters = await searchParams;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "finance")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();
  const [{ data: periods, error: periodsError }, { data: profile }] = await Promise.all([
    supabase
      .from("accounting_periods")
      .select("id, name, starts_on, ends_on, status")
      .eq("dealer_id", dealerId)
      .order("starts_on", { ascending: false }),
    supabase.from("dealer_accounting_profiles").select("base_currency")
      .eq("dealer_id", dealerId).eq("status", "active").maybeSingle()
  ]);
  const periodList = periods ?? [];
  const period = periodList.find((item) => item.id === filters.period_id) ?? periodList[0];
  const currency = profile?.base_currency ?? "DOP";

  let rows = reconcileAuxiliaryControls({ dealerId, mappings: [], auxiliary: [], control: [] });
  let snapshotDate: string | null = null;
  let snapshotError: string | null = null;
  let rulesError: string | null = null;
  let linesError: string | null = null;

  if (period) {
    const [{ data: rules, error: ruleQueryError }, { data: snapshot, error: snapshotQueryError }] = await Promise.all([
      supabase.from("accounting_posting_rules").select("role, account_id")
        .eq("dealer_id", dealerId).in("role", [...ACCOUNTING_CONTROL_ROLES]),
      supabase.from("accounting_auxiliary_imports").select("id, cut_date, version")
        .eq("dealer_id", dealerId).eq("period_id", period.id)
        .order("version", { ascending: false }).limit(1).maybeSingle()
    ]);
    rulesError = ruleQueryError?.message ?? null;
    snapshotError = snapshotQueryError?.message ?? null;
    snapshotDate = snapshot?.cut_date ?? null;

    const accountIds = [...new Set((rules ?? []).map((rule) => rule.account_id))];
    const [{ data: auxiliary, error: auxiliaryError }, { data: control, error: controlQueryError }] = await Promise.all([
      snapshot
        ? supabase.from("accounting_auxiliary_import_lines").select("role, base_amount")
          .eq("dealer_id", dealerId).eq("import_id", snapshot.id)
        : Promise.resolve({ data: [], error: null }),
      accountIds.length
        ? supabase.from("journal_lines")
          .select("account_id, base_debit, base_credit, journal_entries!inner(status, entry_date)")
          .eq("dealer_id", dealerId)
          .in("account_id", accountIds)
          .lte("journal_entries.entry_date", period.ends_on)
          .in("journal_entries.status", ["posted", "reversed"])
        : Promise.resolve({ data: [], error: null })
    ]);
    linesError = auxiliaryError?.message ?? controlQueryError?.message ?? null;

    rows = reconcileAuxiliaryControls({
      dealerId,
      mappings: (rules ?? []).map((rule) => ({
        dealerId,
        role: rule.role as (typeof ACCOUNTING_CONTROL_ROLES)[number],
        accountId: rule.account_id
      })),
      auxiliary: (auxiliary ?? []).map((line) => ({
        dealerId,
        role: line.role as (typeof ACCOUNTING_CONTROL_ROLES)[number],
        baseAmount: String(line.base_amount)
      })),
      control: (control ?? []).map((line) => ({
        dealerId,
        accountId: line.account_id,
        debit: String(line.base_debit),
        credit: String(line.base_credit)
      }))
    });
  }

  const { data: vinGlRows, error: vinGlError } = await supabase.rpc("get_vehicle_inventory_gl_reconciliation", {
    p_dealer_id: dealerId
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Conciliación contable" description="Auxiliares importados contra cuentas de control al cierre del período" />
      <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>

      {periodsError ? <p role="alert" className="text-sm text-destructive">No se pudieron cargar los períodos: {periodsError.message}</p> : null}
      {period ? (
        <>
          <Card>
            <CardHeader><CardTitle>Período de corte</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              <form className="flex flex-wrap items-end gap-3">
                <div className="space-y-1">
                  <label htmlFor="period_id" className="text-sm font-medium">Período</label>
                  <select id="period_id" name="period_id" defaultValue={period.id} className="h-9 min-w-56 rounded-md border bg-background px-2 text-sm">
                    {periodList.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.ends_on}</option>)}
                  </select>
                </div>
                <Button type="submit" size="sm" variant="outline">Ver corte</Button>
                <Badge variant={period.status === "open" ? "secondary" : "default"}>{period.status === "open" ? "Abierto" : "Cerrado"}</Badge>
              </form>
              <p className="text-sm text-muted-foreground">
                Fecha de corte: {period.ends_on} · Moneda base: {currency} · Snapshot: {snapshotDate ?? "no importado"}
              </p>
            </CardContent>
          </Card>

          {rulesError || snapshotError || linesError ? (
            <p role="alert" className="text-sm text-destructive">
              No se completó la conciliación. {[rulesError, snapshotError, linesError].filter(Boolean).join(" · ")}
            </p>
          ) : null}

          <Card>
            <CardHeader><CardTitle>Diferencias al corte</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left">
                    <th className="p-2">Auxiliar</th>
                    <th className="p-2 text-right">Control contable</th>
                    <th className="p-2 text-right">Auxiliar importado</th>
                    <th className="p-2 text-right">Diferencia</th>
                    <th className="p-2">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const status = !row.hasSnapshot
                      ? "Sin snapshot"
                      : !row.hasMapping
                        ? "Sin cuenta de control"
                        : row.balanced ? "Conciliado" : "Diferencia";
                    return (
                      <tr key={row.role} className="border-b">
                        <td className="p-2 font-medium">{ROLE_LABELS[row.role]}</td>
                        <td className="p-2 text-right">{fmtMoney(Number(row.controlCents) / 100, currency)}</td>
                        <td className="p-2 text-right">{fmtMoney(Number(row.auxiliaryCents) / 100, currency)}</td>
                        <td className="p-2 text-right">{fmtMoney(Number(row.differenceCents) / 100, currency)}</td>
                        <td className="p-2"><Badge variant={row.balanced ? "default" : "destructive"}>{status}</Badge></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs text-muted-foreground">
                El cierre se bloquea si falta el snapshot, una cuenta de control o existe cualquier diferencia, incluso de un centavo. No hay override ni ajuste automático.
              </p>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card><CardContent className="py-6 text-sm text-muted-foreground">Cree un período contable para importar auxiliares y conciliar al corte.</CardContent></Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Conciliación de inventario por VIN vs mayor contable</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {vinGlError ? (
            <p role="alert" className="text-sm text-destructive">No se pudo cargar la conciliación por VIN: {vinGlError.message}</p>
          ) : (vinGlRows ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay vehículos propios con costos capitalizados o movimientos de inventario contable.</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Stock / VIN</th>
                  <th className="p-2">Vehículo</th>
                  <th className="p-2">Estado</th>
                  <th className="p-2 text-right">Costo capitalizado</th>
                  <th className="p-2 text-right">Inventario esperado</th>
                  <th className="p-2 text-right">Saldo contable GL</th>
                  <th className="p-2 text-right">Diferencia</th>
                </tr>
              </thead>
              <tbody>
                {(vinGlRows ?? []).map((row) => {
                  const diff = Number(row.variance_dop);
                  return (
                    <tr key={row.vehicle_id} className="border-b">
                      <td className="p-2 font-medium">
                        <Link href={`/inventory/${row.vehicle_id}`} className="underline underline-offset-2">
                          {row.stock_no}
                        </Link>
                        <div className="text-xs text-muted-foreground">{row.vin}</div>
                      </td>
                      <td className="p-2">{row.make} {row.model}</td>
                      <td className="p-2"><Badge variant="outline">{row.vehicle_status}</Badge></td>
                      <td className="p-2 text-right">{fmtMoney(Number(row.capitalized_cost_dop), "DOP")}</td>
                      <td className="p-2 text-right">{fmtMoney(Number(row.expected_inventory_dop), "DOP")}</td>
                      <td className="p-2 text-right">{fmtMoney(Number(row.gl_inventory_net_dop), "DOP")}</td>
                      <td className="p-2 text-right">
                        <Badge variant={Math.abs(diff) < 0.01 ? "default" : "destructive"}>
                          {fmtMoney(diff, "DOP")}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
