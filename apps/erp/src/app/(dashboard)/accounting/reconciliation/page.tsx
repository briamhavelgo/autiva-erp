import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney } from "@/lib/format";

const CONTROL_ROLES = ["accounts_receivable", "accounts_payable", "cash", "bank", "inventory"] as const;
type ControlRole = (typeof CONTROL_ROLES)[number];

export default async function AccountingReconciliationPage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: rules }, { data: receivables }, { data: payables }, { data: cashBoxes }, { data: bankAccounts }, { data: vehicles }] = await Promise.all([
    supabase.from("accounting_posting_rules").select("role, account_id").eq("dealer_id", dealerId).in("role", [...CONTROL_ROLES]),
    supabase.from("receivables").select("total").eq("dealer_id", dealerId).eq("status", "active"),
    supabase.from("payables").select("amount").eq("dealer_id", dealerId).eq("status", "open"),
    supabase.from("cash_boxes").select("balance").eq("dealer_id", dealerId),
    supabase.from("bank_accounts").select("balance").eq("dealer_id", dealerId),
    supabase.from("vehicles").select("purchase_price, purchase_currency, status").eq("dealer_id", dealerId).in("status", ["available", "reserved"])
  ]);

  const accountIdsByRole = new Map<ControlRole, string[]>();
  for (const role of CONTROL_ROLES) {
    accountIdsByRole.set(role, [...new Set((rules ?? []).filter((rule) => rule.role === role).map((rule) => rule.account_id))]);
  }
  const allAccountIds = [...new Set([...accountIdsByRole.values()].flat())];
  const { data: lines } = allAccountIds.length
    ? await supabase
      .from("journal_lines")
      .select("account_id, debit, credit, journal_entries!inner(status)")
      .eq("dealer_id", dealerId)
      .in("account_id", allAccountIds)
      .in("journal_entries.status", ["posted", "reversed"])
    : { data: [] };

  const balanceByAccount = new Map<string, number>();
  for (const line of lines ?? []) {
    balanceByAccount.set(line.account_id, (balanceByAccount.get(line.account_id) ?? 0) + Number(line.debit) - Number(line.credit));
  }
  const control = (role: ControlRole) => (accountIdsByRole.get(role) ?? []).reduce((sum, id) => sum + (balanceByAccount.get(id) ?? 0), 0);
  const sum = (rows: Array<{ [key: string]: unknown }> | null, key: string) => (rows ?? []).reduce((total, row) => total + Number(row[key] ?? 0), 0);
  const inventoryDop = (vehicles ?? []).filter((vehicle) => vehicle.purchase_currency !== "USD").reduce((total, vehicle) => total + Number(vehicle.purchase_price ?? 0), 0);
  const inventoryUsdCount = (vehicles ?? []).filter((vehicle) => vehicle.purchase_currency === "USD").length;

  const rows = [
    { label: "CxC", control: control("accounts_receivable"), source: sum(receivables, "total"), note: "Saldo activo de cuentas por cobrar" },
    { label: "CxP", control: -control("accounts_payable"), source: sum(payables, "amount"), note: "Saldo abierto de cuentas por pagar" },
    { label: "Caja", control: control("cash"), source: sum(cashBoxes, "balance"), note: "Saldo de cajas" },
    { label: "Bancos", control: control("bank"), source: sum(bankAccounts, "balance"), note: "Saldo de cuentas bancarias" },
    { label: "Inventario propio", control: control("inventory"), source: inventoryDop, note: inventoryUsdCount > 0 ? `${inventoryUsdCount} unidad(es) USD requieren costo histórico/conciliación` : "Vehículos disponibles/reservados en DOP" }
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Conciliación contable" description="Auxiliares contra cuentas de control, sin ajustes automáticos" />
      <Button asChild variant="outline" size="sm"><Link href="/accounting">Volver a contabilidad</Link></Button>

      <Card>
        <CardHeader><CardTitle>Diferencias al corte actual</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b text-left"><th className="p-2">Auxiliar</th><th className="p-2 text-right">Control contable</th><th className="p-2 text-right">Fuente</th><th className="p-2 text-right">Diferencia</th><th className="p-2">Estado</th></tr></thead>
            <tbody>
              {rows.map((row) => {
                const difference = Math.round((row.control - row.source) * 100) / 100;
                return (
                  <tr key={row.label} className="border-b">
                    <td className="p-2"><span className="font-medium">{row.label}</span><p className="text-xs text-muted-foreground">{row.note}</p></td>
                    <td className="p-2 text-right">{fmtMoney(row.control, "DOP")}</td>
                    <td className="p-2 text-right">{fmtMoney(row.source, "DOP")}</td>
                    <td className="p-2 text-right">{fmtMoney(difference, "DOP")}</td>
                    <td className="p-2"><Badge variant={Math.abs(difference) < 0.01 ? "default" : "destructive"}>{Math.abs(difference) < 0.01 ? "Conciliado" : "Diferencia"}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">Las diferencias se muestran, no se corrigen automáticamente. El inventario en USD requiere costo/tasa histórica verificable y permanece marcado para revisión.</p>
        </CardContent>
      </Card>
    </div>
  );
}
