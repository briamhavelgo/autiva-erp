import Link from "next/link";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import { getPermissions } from "@/lib/user-permissions";
import {
  EXPENSE_STATUS_LABELS,
  EXPENSE_STATUS_VALUES,
  EXPENSE_STATUS_VARIANTS,
  expenseInvoiceStatus,
  paginate,
  type ExpenseInvoiceStatus,
  parseExpenseListParams
} from "@/lib/expense-invoices";
import { fetchAllPages } from "@/lib/supplier-advance";
import {
  CREDIT_NOTE_STATUS_LABELS,
  CREDIT_NOTE_STATUS_VARIANTS,
  DOCUMENT_KIND_LABELS,
  DOCUMENT_KIND_VARIANTS,
  creditNoteStatus,
  parseDocumentKindParam,
  supplierDocumentTotal,
  type CreditNoteStatus,
  type SupplierDocumentKind
} from "@/lib/supplier-credit-note";

const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

interface ExpenseListRow {
  note: string | null;
  grossAmount: number;
  id: string;
  kind: SupplierDocumentKind;
  ncf: string;
  issueDate: string;
  supplierId: string | null;
  supplierName: string;
  currency: string;
  account: string | null;
  amount: number;
  settled: number;
  dueDate: string | null;
  /** Estado normalizado para filtrar; en una nota de crédito sale del estado propio de la nota. */
  status: ExpenseInvoiceStatus;
  creditStatus: CreditNoteStatus | null;
}

export default async function ExpenseInvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.profile.dealer_id!;
  const rawParams = await searchParams;
  const params = parseExpenseListParams(rawParams);
  const kindFilter = parseDocumentKindParam(rawParams.kind);
  const supabase = await createSupabaseServerClient();

  // `payables` va sin `!inner`: la nota de crédito no tiene cuenta por pagar y también se lista aquí.
  const [documentsResult, totalsResult, suppliersResult, creditNoteApplications] = await Promise.all([
    supabase
      .from("supplier_tax_documents")
      .select("id, ncf, note, issue_date, supplier_id, supplier_name, currency, record_status, document_kind, expense_account_id, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip, payables(id, amount, status, due_date)")
      .eq("dealer_id", dealerId)
      .order("issue_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(2000),
    supabase.rpc("get_payable_settlement_totals"),
    supabase.from("suppliers").select("id, name").eq("dealer_id", dealerId).order("name"),
    fetchAllPages((from, to) => supabase.from("payments")
      .select("credit_note_id, amount")
      .eq("dealer_id", dealerId)
      .not("credit_note_id", "is", null)
      .eq("record_status", "active")
      .order("created_at")
      .order("id")
      .range(from, to), "No se pudieron leer las aplicaciones de notas de crédito.")
  ]);
  if (documentsResult.error) throw new Error("No se pudieron cargar las facturas de gasto.");
  if (totalsResult.error) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");
  const appliedByCreditNote = new Map<string, number>();
  for (const application of creditNoteApplications) {
    if (!application.credit_note_id) continue;
    appliedByCreditNote.set(application.credit_note_id, Math.round(((appliedByCreditNote.get(application.credit_note_id) ?? 0) + Number(application.amount)) * 100) / 100);
  }

  const accountIds = [...new Set((documentsResult.data ?? []).map((document) => document.expense_account_id).filter((id): id is string => Boolean(id)))];
  const accountsResult = accountIds.length
    ? await supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).in("id", accountIds)
    : { data: [], error: null };
  if (accountsResult.error) throw new Error("No se pudieron cargar las cuentas de gasto.");
  const accountById = new Map((accountsResult.data ?? []).map((account) => [account.id, `${account.code} · ${account.name}`]));
  const settledByPayable = new Map((totalsResult.data ?? []).map((row) => [row.payable_id, Number(row.settled_amount)]));

  const CREDIT_NOTE_TO_LIST_STATUS = { new: "pending", partial: "partial", applied: "paid", voided: "voided" } as const;
  const invoices = (documentsResult.data ?? []).flatMap<ExpenseListRow>((document) => {
    const kind = document.document_kind as SupplierDocumentKind;
    const common = {
      id: document.id,
      kind,
      ncf: document.ncf,
      note: document.note,
      grossAmount: supplierDocumentTotal(document),
      issueDate: document.issue_date,
      supplierId: document.supplier_id,
      supplierName: document.supplier_name,
      currency: document.currency,
      account: document.expense_account_id ? accountById.get(document.expense_account_id) ?? null : null
    };
    // La nota de crédito no tiene cuenta por pagar: su valor es un crédito que se va aplicando a las facturas del proveedor.
    if (kind === "credit_note") {
      const amount = supplierDocumentTotal(document);
      const applied = appliedByCreditNote.get(document.id) ?? 0;
      const status = creditNoteStatus({ amount, applied, recordStatus: document.record_status });
      return [{ ...common, amount, settled: applied, dueDate: null, status: CREDIT_NOTE_TO_LIST_STATUS[status], creditStatus: status }];
    }
    const payable = document.payables[0];
    if (!payable) return [];
    const amount = Number(payable.amount);
    const settled = settledByPayable.get(payable.id) ?? 0;
    return [{
      ...common,
      amount,
      settled,
      dueDate: payable.due_date,
      status: expenseInvoiceStatus({ recordStatus: document.record_status, payableStatus: payable.status, amount, settled }),
      creditStatus: null
    }];
  });

  const filtered = invoices.filter((invoice) =>
    (!params.status || invoice.status === params.status)
    && (!params.supplier || invoice.supplierId === params.supplier)
    && (!kindFilter || invoice.kind === kindFilter));
  const view = paginate(filtered, params.page);
  const canCreate = permissions.has("finance.payables") && permissions.has("ncf.supplier_tax_documents");

  const pageHref = (page: number) => {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    if (params.supplier) query.set("supplier", params.supplier);
    if (kindFilter) query.set("kind", kindFilter);
    if (page > 1) query.set("page", String(page));
    const text = query.toString();
    return `/finance/expenses${text ? `?${text}` : ""}`;
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Facturas de gasto"
        description="Comprobantes de proveedor con su cuenta por pagar y su asiento. Las notas de crédito reversan una compra y se aplican desde Finanzas → Por pagar. Lo que registras aquí también va al 606."
        backHref="/finance"
        backLabel="Finanzas"
        createHref={canCreate ? "/finance/expenses/new" : undefined}
        createLabel="Nueva factura de gasto"
      />

      <form method="get" action="/finance/expenses" className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          Tipo
          <select name="kind" defaultValue={kindFilter ?? ""} className={selectClass}>
            <option value="">Todos</option>
            {(Object.keys(DOCUMENT_KIND_LABELS) as SupplierDocumentKind[]).map((kind) => <option key={kind} value={kind}>{DOCUMENT_KIND_LABELS[kind]}</option>)}
          </select>
        </label>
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
        {params.status || params.supplier || kindFilter ? <Button asChild variant="ghost" size="sm"><Link href="/finance/expenses">Quitar filtros</Link></Button> : null}
      </form>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Fecha</TableHead>
              <TableHead>Proveedor</TableHead>
              <TableHead>Tipo</TableHead>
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
                <TableCell><StatusBadge value={invoice.kind} labels={DOCUMENT_KIND_LABELS} variants={DOCUMENT_KIND_VARIANTS} /></TableCell>
                 <TableCell><span className="font-mono text-xs">{invoice.ncf}</span>
                   {invoice.note ? <p className="max-w-48 truncate text-xs text-muted-foreground" title={invoice.note}>{invoice.note}</p> : null}
                 </TableCell>
                <TableCell>{invoice.account ?? "-"}</TableCell>
                 <TableCell className="text-right">{invoice.kind === "credit_note" ? `-${fmtMoney(invoice.grossAmount, invoice.currency)}` : fmtMoney(invoice.grossAmount, invoice.currency)}</TableCell>
                <TableCell className="text-right">
                  {invoice.status === "voided" ? "-" : invoice.kind === "credit_note"
                    ? <span title="Crédito disponible para aplicar">{fmtMoney(Math.max(invoice.amount - invoice.settled, 0), invoice.currency)} a favor</span>
                    : fmtMoney(Math.max(invoice.amount - invoice.settled, 0), invoice.currency)}
                </TableCell>
                <TableCell>{invoice.dueDate ? fmtDate(invoice.dueDate) : "-"}</TableCell>
                <TableCell>
                  {invoice.creditStatus
                    ? <StatusBadge value={invoice.creditStatus} labels={CREDIT_NOTE_STATUS_LABELS} variants={CREDIT_NOTE_STATUS_VARIANTS} />
                    : <StatusBadge value={invoice.status} labels={EXPENSE_STATUS_LABELS} variants={EXPENSE_STATUS_VARIANTS} />}
                </TableCell>
                <TableCell><Button asChild variant="link" size="sm"><Link href={`/finance/expenses/${invoice.id}`}>Ver</Link></Button></TableCell>
              </TableRow>
            )) : (
              <TableRow>
                <TableCell colSpan={10} className="py-10 text-center text-sm text-muted-foreground">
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
