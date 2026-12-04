import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtMoney } from "@/lib/format";
import { SUPPLIER_TYPES, supplierBalances } from "@/lib/supplier-profile";

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";
  const status = ["activos", "inactivos", "todos"].includes(first(params.estado)) ? first(params.estado) : "activos";
  const query = first(params.q).trim().toLowerCase();

  const supabase = await createSupabaseServerClient();
  const [suppliersResult, payablesResult, totalsResult] = await Promise.all([
    supabase
      .from("suppliers")
      .select("id, name, rnc, supplier_type, is_active, payment_terms_days, itbis_retention_pct, contact_name, phone")
      .eq("dealer_id", dealerId)
      .order("name")
      .limit(1000),
    supabase.from("payables").select("id, supplier_id, amount, currency, status").eq("dealer_id", dealerId).eq("status", "open").not("supplier_id", "is", null).limit(5000),
    supabase.rpc("get_payable_settlement_totals")
  ]);
  if (suppliersResult.error) throw new Error("No se pudieron cargar los proveedores.");
  if (payablesResult.error || totalsResult.error) throw new Error("No se pudieron leer los saldos de los proveedores.");

  const settledByPayable = new Map((totalsResult.data ?? []).map((row) => [row.payable_id, Number(row.settled_amount)]));
  const payablesBySupplier = new Map<string, { currency: string; amount: number; settled: number; status: string }[]>();
  for (const payable of payablesResult.data ?? []) {
    if (!payable.supplier_id) continue;
    payablesBySupplier.set(payable.supplier_id, [
      ...(payablesBySupplier.get(payable.supplier_id) ?? []),
      { currency: payable.currency, amount: Number(payable.amount), settled: settledByPayable.get(payable.id) ?? 0, status: payable.status }
    ]);
  }

  const suppliers = (suppliersResult.data ?? [])
    .filter((supplier) => status === "todos" || (status === "activos" ? supplier.is_active : !supplier.is_active))
    .filter((supplier) => !query || supplier.name.toLowerCase().includes(query) || (supplier.rnc ?? "").replace(/\D/g, "").includes(query.replace(/\D/g, "") || "\u0000"));
  const typeLabel = new Map<string, string>(SUPPLIER_TYPES.map((type) => [type.value, type.label]));

  return (
    <div className="space-y-4">
      <PageHeader
        title="Proveedores"
        description="Ficha fiscal y de pago de cada proveedor, con sus facturas, cuentas por pagar y el saldo pendiente."
        backHref="/finance"
        backLabel="Finanzas"
      />

      <form method="get" action="/finance/suppliers" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Buscar
          <input name="q" defaultValue={first(params.q)} placeholder="Nombre o RNC" className={`${selectClass} w-56`} />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Estado
          <select name="estado" defaultValue={status} className={selectClass}>
            <option value="activos">Activos</option>
            <option value="inactivos">Inactivos</option>
            <option value="todos">Todos</option>
          </select>
        </label>
        <Button type="submit" variant="outline" size="sm">Filtrar</Button>
      </form>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Proveedor</TableHead>
              <TableHead>RNC o cédula</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead>Condición</TableHead>
              <TableHead>Ret. ITBIS</TableHead>
              <TableHead className="text-right">Saldo pendiente</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.length ? suppliers.map((supplier) => {
              const balances = supplierBalances(payablesBySupplier.get(supplier.id) ?? []);
              return (
                <TableRow key={supplier.id}>
                  <TableCell><Link href={`/finance/suppliers/${supplier.id}`} className="font-medium underline-offset-4 hover:underline">{supplier.name}</Link></TableCell>
                  <TableCell className="font-mono text-xs">{supplier.rnc ?? "-"}</TableCell>
                  <TableCell>{typeLabel.get(supplier.supplier_type) ?? supplier.supplier_type}</TableCell>
                  <TableCell>{supplier.payment_terms_days === null ? "-" : supplier.payment_terms_days === 0 ? "De contado" : `${supplier.payment_terms_days} días`}</TableCell>
                  <TableCell>{supplier.itbis_retention_pct ? `${supplier.itbis_retention_pct} %` : "-"}</TableCell>
                  <TableCell className="text-right">{balances.length ? balances.map((balance) => fmtMoney(balance.pending, balance.currency)).join(" · ") : "-"}</TableCell>
                  <TableCell><Badge variant={supplier.is_active ? "success" : "outline"}>{supplier.is_active ? "Activo" : "Inactivo"}</Badge></TableCell>
                </TableRow>
              );
            }) : (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  {query || status !== "activos" ? "Ningún proveedor coincide con el filtro." : "Todavía no hay proveedores."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">{suppliers.length} {suppliers.length === 1 ? "proveedor" : "proveedores"}. Un proveedor inactivo no se ofrece en documentos nuevos; sus documentos anteriores se conservan.</p>
    </div>
  );
}
