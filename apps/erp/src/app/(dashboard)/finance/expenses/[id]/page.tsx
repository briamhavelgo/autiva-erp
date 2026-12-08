import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Button, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import { EXPENSE_STATUS_LABELS, EXPENSE_STATUS_VARIANTS, expenseInvoiceStatus } from "@/lib/expense-invoices";
import { JournalEntryPanel } from "@/components/accounting/journal-entry-panel";

const EXPENSE_TYPE_LABELS: Record<number, string> = {
  1: "Gastos de personal",
  2: "Trabajos, suministros y servicios",
  3: "Arrendamientos",
  4: "Gastos de activos fijos",
  5: "Gastos de representación",
  6: "Otras deducciones admitidas",
  7: "Gastos financieros",
  8: "Gastos extraordinarios",
  9: "Costo de venta",
  10: "Adquisiciones de activos",
  11: "Gastos de seguros"
};

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

export default async function ExpenseInvoiceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: document } = await supabase
    .from("supplier_tax_documents")
    .select("*, payables(id, amount, status, due_date)")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!document) notFound();
  const payable = document.payables[0] ?? null;

  const [totalsResult, accountResult] = await Promise.all([
    payable ? supabase.rpc("get_payable_settlement_totals") : Promise.resolve({ data: [], error: null }),
    document.expense_account_id
      ? supabase.from("accounting_accounts").select("id, code, name").eq("id", document.expense_account_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null, error: null })
  ]);
  if (totalsResult.error) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");

  const amount = payable ? Number(payable.amount) : 0;
  const invoiceTotal = Number(document.amount_goods) + Number(document.amount_services) +
    Number(document.itbis_facturado) + Number(document.isc) + Number(document.other_taxes) + Number(document.legal_tip);
  const settled = payable ? Number((totalsResult.data ?? []).find((row) => row.payable_id === payable.id)?.settled_amount ?? 0) : 0;
  const status = payable
    ? expenseInvoiceStatus({ recordStatus: document.record_status, payableStatus: payable.status, amount, settled })
    : null;
  const currency = document.currency;
  const expenseAccount = accountResult.data ? `${accountResult.data.code} · ${accountResult.data.name}` : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Factura de gasto · ${document.ncf}`}
        description={document.supplier_name}
        backHref="/finance/expenses"
        backLabel="Facturas de gasto"
      />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <CardTitle>{payable ? "Comprobante y cuenta por pagar" : "Comprobante fiscal"}</CardTitle>
          {status ? <StatusBadge value={status} labels={EXPENSE_STATUS_LABELS} variants={EXPENSE_STATUS_VARIANTS} /> : null}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Fecha del comprobante">{fmtDate(document.issue_date)}</Field>
            <Field label="Vence">{payable?.due_date ? fmtDate(payable.due_date) : "-"}</Field>
            <Field label="Tipo de bienes y servicios">{String(document.expense_type).padStart(2, "0")} · {EXPENSE_TYPE_LABELS[document.expense_type] ?? ""}</Field>
            <Field label="Cuenta de gasto">{expenseAccount ?? "-"}</Field>
            <Field label="Total de la factura">{payable ? fmtMoney(amount, currency) : fmtMoney(invoiceTotal, currency)}</Field>
            <Field label="Aplicado">{payable ? fmtMoney(settled, currency) : "-"}</Field>
            <Field label="Pendiente">{status === "voided" || !payable ? "-" : fmtMoney(Math.max(amount - settled, 0), currency)}</Field>
            <Field label="Moneda">{currency}</Field>
          </dl>
          {document.record_status === "voided" ? (
            <p className="mt-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">Anulada{document.void_reason ? `: ${document.void_reason}` : ""}.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href="/impuestos/606">Ver en el 606</Link></Button>
            {payable ? <Button asChild variant="outline" size="sm"><Link href="/finance">Cuentas por pagar</Link></Button> : null}
          </div>
        </CardContent>
      </Card>

      <JournalEntryPanel
        sources={[{ sourceType: "supplier_tax_document", sourceId: document.id }]}
        journalHref="/accounting/journal"
      />
    </div>
  );
}
