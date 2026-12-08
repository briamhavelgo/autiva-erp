import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney, fmtMoneyDecimal } from "@/lib/format";
import { EXPENSE_STATUS_LABELS, EXPENSE_STATUS_VARIANTS, expenseInvoiceStatus } from "@/lib/expense-invoices";
import { toCents, fromCents } from "@/lib/journal-ledger";
import {
  CREDIT_NOTE_STATUS_LABELS,
  CREDIT_NOTE_STATUS_VARIANTS,
  DOCUMENT_KIND_LABELS,
  creditNoteStatus,
  supplierDocumentTotal,
  type SupplierDocumentKind
} from "@/lib/supplier-credit-note";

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
  const kind = document.document_kind as SupplierDocumentKind;
  const isCreditNote = kind === "credit_note";
  const payable = document.payables[0] ?? null;
  // La nota de crédito no tiene cuenta por pagar; todo lo demás sí.
  if (!payable && !isCreditNote) notFound();

  const [entriesResult, totalsResult, accountResult, applicationsResult] = await Promise.all([
    supabase
      .from("journal_entries")
      .select("id, entry_no, entry_date, description, status, journal_lines(id, account_id, debit, credit, currency)")
      .eq("dealer_id", dealerId)
      .eq("source_type", "supplier_tax_document")
      .eq("source_id", id)
      .order("entry_no"),
    payable ? supabase.rpc("get_payable_settlement_totals") : Promise.resolve({ data: [], error: null }),
    document.expense_account_id
      ? supabase.from("accounting_accounts").select("id, code, name").eq("id", document.expense_account_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    isCreditNote
      ? supabase.from("payments")
        .select("id, date, amount, currency, note, record_status, payables(description)", { count: "exact" })
        .eq("dealer_id", dealerId)
        .eq("credit_note_id", id)
        .order("date")
        .order("created_at")
        .limit(1000)
      : Promise.resolve({ data: [], count: null, error: null })
  ]);
  if (entriesResult.error) throw new Error("No se pudo cargar el asiento de la factura.");
  if (totalsResult.error) throw new Error("No se pudieron leer los totales aplicados a las cuentas por pagar.");
  const creditBalanceResult = isCreditNote && document.record_status !== "voided" && document.supplier_id
    ? await supabase.rpc("get_supplier_credit_note_balances", {
      p_dealer_id: dealerId,
      p_supplier_id: document.supplier_id,
      p_note_ids: [id],
      p_details_only: true
    })
    : null;

  const entries = entriesResult.data ?? [];
  const lineAccountIds = [...new Set(entries.flatMap((entry) => entry.journal_lines.map((line) => line.account_id)))];
  const accountNames = new Map<string, string>();
  if (lineAccountIds.length) {
    const { data: accounts } = await supabase.from("accounting_accounts").select("id, code, name").eq("dealer_id", dealerId).in("id", lineAccountIds);
    for (const account of accounts ?? []) accountNames.set(account.id, `${account.code} · ${account.name}`);
  }

  const currency = document.currency;
  const expenseAccount = accountResult.data ? `${accountResult.data.code} · ${accountResult.data.name}` : null;
  const kindLabel = DOCUMENT_KIND_LABELS[kind];
  const applications = applicationsResult.data ?? [];
  const applicationsTruncated = isCreditNote && (
    (applicationsResult.count !== null && applicationsResult.count > applications.length)
    || applications.length === 1000
  );
  const noteBalance = creditBalanceResult?.data?.find((row) =>
    row.note_id === id && row.amount !== null && row.applied_amount !== null && row.available_amount !== null
  );
  const noteBalanceUnavailable = isCreditNote && document.record_status !== "voided"
    && (!noteBalance || Boolean(creditBalanceResult?.error));
  // Factura o nota de débito: su cuenta por pagar. Nota de crédito: su valor y lo que ya se aplicó a facturas.
  const amount = payable ? Number(payable.amount) : isCreditNote && noteBalance ? Number(noteBalance.amount) : supplierDocumentTotal(document);
  const settled = payable
    ? Number((totalsResult.data ?? []).find((row) => row.payable_id === payable.id)?.settled_amount ?? 0)
    : isCreditNote && noteBalance ? Number(noteBalance.applied_amount) : 0;
  const status = payable
    ? expenseInvoiceStatus({ recordStatus: document.record_status, payableStatus: payable.status, amount, settled })
    : null;
  const noteStatus = isCreditNote && !noteBalanceUnavailable ? creditNoteStatus({ amount, applied: settled, recordStatus: document.record_status }) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${isCreditNote || kind === "debit_note" ? kindLabel : "Factura de gasto"} · ${document.ncf}`}
        description={document.supplier_name}
        backHref="/finance/expenses"
        backLabel="Facturas de gasto"
      />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3">
          <CardTitle>{isCreditNote ? "Comprobante y crédito a favor" : "Comprobante y cuenta por pagar"}</CardTitle>
          {noteStatus
            ? <StatusBadge value={noteStatus} labels={CREDIT_NOTE_STATUS_LABELS} variants={CREDIT_NOTE_STATUS_VARIANTS} />
            : noteBalanceUnavailable
              ? <Badge variant="outline">Saldo no disponible</Badge>
              : status ? <StatusBadge value={status} labels={EXPENSE_STATUS_LABELS} variants={EXPENSE_STATUS_VARIANTS} /> : null}
        </CardHeader>
        <CardContent>
          {applicationsTruncated ? <p role="alert" className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">El historial de aplicaciones está truncado; los saldos mostrados provienen del saldo consolidado.</p> : null}
          {isCreditNote && applicationsResult.error ? <p role="alert" className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">No se pudo cargar el historial de aplicaciones; los saldos mostrados provienen del saldo consolidado.</p> : null}
          {noteBalanceUnavailable ? <p role="alert" className="mb-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">No se pudo cargar el saldo consolidado de esta nota de crédito.</p> : null}
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Fecha del comprobante">{fmtDate(document.issue_date)}</Field>
            {isCreditNote ? (
              <Field label="Factura que modifica">
                {document.modified_document_id
                  ? <Link href={`/finance/expenses/${document.modified_document_id}`} className="font-mono text-xs underline-offset-4 hover:underline">{document.modified_ncf}</Link>
                  : <span className="font-mono text-xs">{document.modified_ncf ?? "-"}</span>}
              </Field>
            ) : <Field label="Vence">{payable?.due_date ? fmtDate(payable.due_date) : "-"}</Field>}
            <Field label="Tipo de bienes y servicios">{String(document.expense_type).padStart(2, "0")} · {EXPENSE_TYPE_LABELS[document.expense_type] ?? ""}</Field>
            <Field label="Cuenta de gasto">{expenseAccount ?? "-"}</Field>
            <Field label={isCreditNote ? "Total de la nota de crédito" : kind === "debit_note" ? "Total de la nota de débito" : "Total de la factura"}>{fmtMoney(amount, currency)}</Field>
            <Field label="Aplicado">{noteBalanceUnavailable || document.record_status === "voided" ? "-" : fmtMoney(settled, currency)}</Field>
            <Field label={isCreditNote ? "Crédito disponible" : "Pendiente"}>
              {document.record_status === "voided" || noteBalanceUnavailable || status === "voided" ? "-" : fmtMoney(isCreditNote && noteBalance ? Number(noteBalance.available_amount) : Math.max(amount - settled, 0), currency)}
            </Field>
            <Field label="Moneda">{currency}</Field>
            {kind === "debit_note" && document.modified_ncf ? <Field label="Factura que modifica"><span className="font-mono text-xs">{document.modified_ncf}</span></Field> : null}
          </dl>
          {document.record_status === "voided" ? (
            <p className="mt-4 rounded-md bg-muted p-3 text-sm text-muted-foreground">Anulada{document.void_reason ? `: ${document.void_reason}` : ""}.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link href="/impuestos/606">Ver en el 606</Link></Button>
            <Button asChild variant="outline" size="sm"><Link href="/finance">{isCreditNote ? "Aplicar desde Por pagar" : "Cuentas por pagar"}</Link></Button>
          </div>
        </CardContent>
      </Card>

      {isCreditNote ? (
        <Card>
          <CardHeader><CardTitle>Aplicaciones a facturas</CardTitle></CardHeader>
          <CardContent>
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fecha</TableHead>
                    <TableHead>Cuenta por pagar</TableHead>
                    <TableHead className="text-right">Monto</TableHead>
                    <TableHead>Estado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {applications.length ? applications.map((application) => (
                    <TableRow key={application.id}>
                      <TableCell>{fmtDate(application.date)}</TableCell>
                      <TableCell>{application.payables?.description ?? "-"}</TableCell>
                      <TableCell className="text-right">{fmtMoney(Number(application.amount), application.currency)}</TableCell>
                      <TableCell>{application.record_status === "voided" ? <Badge variant="outline">Anulada</Badge> : <Badge variant="success">Aplicada</Badge>}</TableCell>
                    </TableRow>
                  )) : (
                    <TableRow><TableCell colSpan={4} className="py-6 text-center text-sm text-muted-foreground">Todavía no se ha aplicado a ninguna factura.</TableCell></TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Para deshacer una aplicación, anula el pago en la cuenta por pagar (Finanzas → Por pagar → Pagos).</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Asiento generado</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {entries.length ? entries.map((entry) => {
            const debit = entry.journal_lines.reduce((sum, line) => sum + toCents(line.debit), 0);
            const credit = entry.journal_lines.reduce((sum, line) => sum + toCents(line.credit), 0);
            return (
              <div key={entry.id} className="space-y-2">
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">Asiento {entry.entry_no} · {fmtDate(entry.entry_date)}</span>
                  <span className="text-muted-foreground">{entry.description}</span>
                  {entry.status === "reversed" ? <Badge variant="destructive">Reversado</Badge> : null}
                </p>
                <div className="rounded-lg border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Cuenta</TableHead>
                        <TableHead className="text-right">Débito</TableHead>
                        <TableHead className="text-right">Crédito</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {[...entry.journal_lines].sort((a, b) => Number(b.debit) - Number(a.debit)).map((line) => (
                        <TableRow key={line.id}>
                          <TableCell>{accountNames.get(line.account_id) ?? line.account_id}</TableCell>
                          <TableCell className="text-right">{Number(line.debit) ? fmtMoneyDecimal(Number(line.debit), line.currency) : ""}</TableCell>
                          <TableCell className="text-right">{Number(line.credit) ? fmtMoneyDecimal(Number(line.credit), line.currency) : ""}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow>
                        <TableCell className="font-medium">Totales</TableCell>
                        <TableCell className="text-right font-medium">{fmtMoneyDecimal(fromCents(debit), currency)}</TableCell>
                        <TableCell className="text-right font-medium">{fmtMoneyDecimal(fromCents(credit), currency)}</TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>
              </div>
            );
          }) : (
            <p className="text-sm text-muted-foreground">
              Esta factura todavía no tiene asiento. Si el período está cerrado o falta una regla contable, el evento queda pendiente en la conciliación contable.
            </p>
          )}
          <p className="text-xs text-muted-foreground">Solo lectura: el asiento lo genera el sistema al registrar la factura.</p>
        </CardContent>
      </Card>
    </div>
  );
}
