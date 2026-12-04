import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import { canEditModule } from "@/lib/permissions";
import {
  EXPENSE_STATUS_LABELS,
  EXPENSE_STATUS_VALUES,
  EXPENSE_STATUS_VARIANTS,
  expenseInvoiceStatus,
  paginate,
  parseExpenseListParams
} from "@/lib/expense-invoices";

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

export default async function ExpenseInvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const params = parseExpenseListParams(await searchParams);
  const supabase = await createSupabaseServerClient();

  const [documentsResult, totalsResult, suppliersResult] = await Promise.all([
    supabase
      .from("supplier_tax_documents")
      .select("id, ncf, issue_date, supplier_id, supplier_name, currency, record_status, expense_account_id, payables!inner(id, amount, status, due_date)")
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(2000),
    supabase.rpc("get_payable_settlement_totals"),
    supabase.from("suppliers").select("id, name").eq("dealer_id", dealerId).order("name")
  ]);
  if (documentsResult.error) throw new Error("No se pudieron cargar las facturas de gasto.");
  if (totalsResult.error) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");

  const accountIds = [...new Set((documentsResult.data ?? []).map((document) => document.expense_account_id).filter((id): id is string => Boolean(id)))];
  const accountsResult = accountIds.length
    ? await supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).in("id", accountIds)
    : { data: [], error: null };
  if (accountsResult.error) throw new Error("No se pudieron cargar las cuentas de gasto.");
  const accountById = new Map((accountsResult.data ?? []).map((account) => [account.id, `${account.code} · ${account.name}`]));
  const settledByPayable = new Map((totalsResult.data ?? []).map((row) => [row.payable_id, Number(row.settled_amount)]));

  const invoices = (documentsResult.data ?? []).flatMap((document) => {
    const payable = document.payables[0];
    if (!payable) return [];
    const amount = Number(payable.amount);
    const settled = settledByPayable.get(payable.id) ?? 0;
    return [{
      id: document.id,
      ncf: document.ncf,
      issueDate: document.issue_date,
      supplierId: document.supplier_id,
      supplierName: document.supplier_name,
      currency: document.currency,
      account: document.expense_account_id ? accountById.get(document.expense_account_id) ?? null : null,
      amount,
      settled,
      dueDate: payable.due_date,
      status: expenseInvoiceStatus({ recordStatus: document.record_status, payableStatus: payable.status, amount, settled })
    }];
  });

  const filtered = invoices.filter((invoice) => (!params.status || invoice.status === params.status) && (!params.supplier || invoice.supplierId === params.supplier));
  const view = paginate(filtered, params.page);
  const canCreate = canEditModule(session.profile.role, "finance");

  const pageHref = (page: number) => {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    if (params.supplier) query.set("supplier", params.supplier);
    if (page > 1) query.set("page", String(page));
    const text = query.toString();
    return `/finance/expenses${text ? `?${text}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Facturas de gasto"
        description="Comprobantes de proveedor con su cuenta por pagar y su asiento. Lo que registras aquí también va al 606."
        backHref="/finance"
        backLabel="Finanzas"
        createHref={canCreate ? "/finance/expenses/new" : undefined}
        createLabel="Nueva factura de gasto"
      />

      <form method="get" action="/finance/expenses" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Estado
          <select name="status" defaultValue={params.status ?? ""} className={selectClass}>
            <option value="">Todos</option>
            {EXPENSE_STATUS_VALUES.map((status) => <option key={status} value={status}>{EXPENSE_STATUS_LABELS[status]}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Proveedor
          <select name="supplier" defaultValue={params.supplier ?? ""} className={selectClass}>
            <option value="">Todos</option>
            {(suppliersResult.data ?? []).map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}
          </select>
        </label>
        <Button type="submit" variant="outline" size="sm">Filtrar</Button>
        {params.status || params.supplier ? <Button asChild variant="ghost" size="sm"><Link href="/finance/expenses">Quitar filtros</Link></Button> : null}
      </form>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>NCF</TableHead>
              <TableHead>Cuenta de gasto</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Pendiente</TableHead>
              <TableHead>Vence</TableHead>
              <TableHead>Estado</TableHead>
              <TableHead><span className="sr-only">Detalle</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {view.rows.length ? view.rows.map((invoice) => (
              <TableRow key={invoice.id}>
                <TableCell>{fmtDate(invoice.issueDate)}</TableCell>
                <TableCell>{invoice.supplierId ? <Link href={`/finance/suppliers/${invoice.supplierId}`} className="underline-offset-4 hover:underline">{invoice.supplierName}</Link> : invoice.supplierName}</TableCell>
                <TableCell className="font-mono text-xs">{invoice.ncf}</TableCell>
                <TableCell>{invoice.account ?? "-"}</TableCell>
                <TableCell className="text-right">{fmtMoney(invoice.amount, invoice.currency)}</TableCell>
                <TableCell className="text-right">{invoice.status === "voided" ? "-" : fmtMoney(Math.max(invoice.amount - invoice.settled, 0), invoice.currency)}</TableCell>
                <TableCell>{invoice.dueDate ? fmtDate(invoice.dueDate) : "-"}</TableCell>
                <TableCell><StatusBadge value={invoice.status} labels={EXPENSE_STATUS_LABELS} variants={EXPENSE_STATUS_VARIANTS} /></TableCell>
                <TableCell><Button asChild variant="link" size="sm"><Link href={`/finance/expenses/${invoice.id}`}>Ver</Link></Button></TableCell>
              </TableRow>
            )) : (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  {invoices.length ? "Ninguna factura coincide con los filtros." : "Todavía no hay facturas de gasto. Registra la primera con «Nueva factura de gasto»."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>{view.total} {view.total === 1 ? "factura" : "facturas"} · página {view.page} de {view.totalPages}</span>
        <span className="flex gap-2">
          {view.page > 1 ? <Button asChild variant="outline" size="sm"><Link href={pageHref(view.page - 1)}>Anterior</Link></Button> : null}
          {view.page < view.totalPages ? <Button asChild variant="outline" size="sm"><Link href={pageHref(view.page + 1)}>Siguiente</Link></Button> : null}
        </span>
      </div>
    </div>
  );
}
