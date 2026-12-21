import { randomUUID } from "node:crypto";
import { Fragment } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate, fmtMoney } from "@/lib/format";
import { getPermissions } from "@/lib/user-permissions";
import { groupSupplierPayments, prepareSupplierPaymentHistory, supplierBatchDocumentIds, supplierPaymentHistoryIsPartial, type SupplierPaymentView } from "@/lib/supplier-payment-batch";
import {
  PAYABLE_STATUS_LABELS,
  PAYABLE_STATUS_VARIANTS,
  payableStatusKey
} from "@/lib/expense-invoices";
import {
  BANK_ACCOUNT_TYPES,
  EXPENSE_TYPE_OPTIONS,
  ISR_RETENTION_TYPE_OPTIONS,
  SUPPLIER_TYPES,
  supplierBalancesForHistory
} from "@/lib/supplier-profile";
import {
  CREDIT_NOTE_STATUS_LABELS,
  CREDIT_NOTE_STATUS_VARIANTS,
  DOCUMENT_KIND_LABELS,
  creditNoteStatus,
  type SupplierDocumentKind
} from "@/lib/supplier-credit-note";
import { RecordSupplierBatchPayment, VoidSupplierBatchDialog, type PayableBatchOption } from "../../finance-forms";
import { SupplierProfileDialog } from "../supplier-profile-dialog";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children || "-"}</dd>
    </div>
  );
}

const SUPPLIER_FINANCIAL_DETAIL_ROLES = ["owner", "admin", "manager", "finance"];
const PAYABLE_HISTORY_LIMIT = 200;
const PAYMENT_HISTORY_LIMIT = 500;

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  check: "Cheque",
  card: "Tarjeta",
  credit: "Crédito",
  barter: "Permuta",
  credit_note: "Nota de crédito",
  mixed: "Mixto",
  advance: "Anticipo aplicado"
};

export default async function SupplierProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.profile.dealer_id!;
  const role = session.profile.role;
  const supabase = await createSupabaseServerClient();

  const { data: supplier } = await supabase.from("suppliers").select("*").eq("id", id).eq("dealer_id", dealerId).maybeSingle();
  if (!supplier) notFound();

  const canSeeBank = SUPPLIER_FINANCIAL_DETAIL_ROLES.includes(role);
  const canSeeTaxDocuments = SUPPLIER_FINANCIAL_DETAIL_ROLES.includes(role);
  const [bankResult, documentsResult, payablesResult, totalsResult] = await Promise.all([
    canSeeBank
      ? supabase.from("supplier_bank_accounts").select("bank_name, account_number, account_type").eq("supplier_id", id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    canSeeTaxDocuments
      ? supabase
          .from("supplier_tax_documents")
          .select("id, ncf, issue_date, currency, exchange_rate, record_status, document_kind, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip")
          .eq("dealer_id", dealerId)
          .eq("supplier_id", id)
          .order("issue_date", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("payables")
      .select("id, description, amount, currency, status, due_date, supplier_tax_document_id", { count: "exact" })
      .eq("dealer_id", dealerId)
      .eq("supplier_id", id)
      .order("created_at", { ascending: false })
      .limit(PAYABLE_HISTORY_LIMIT),
    supabase.rpc("get_payable_settlement_totals")
  ]);
  if (bankResult.error || documentsResult.error || payablesResult.error || totalsResult.error) throw new Error("No se pudo cargar la ficha del proveedor.");

  const creditNotes = (documentsResult.data ?? []).filter((document) => document.document_kind === "credit_note" && document.record_status === "active");
  const creditBalancesResult = canSeeTaxDocuments
    ? await supabase.rpc("get_supplier_credit_note_balances", {
      p_dealer_id: dealerId,
      p_supplier_id: id,
      p_note_ids: creditNotes.map((note) => note.id)
    })
    : { data: [], error: null };
  if (creditBalancesResult.error) throw new Error("No se pudieron leer los saldos de las notas de crédito.");
  const balanceByNote = new Map<string, { amount: number; applied: number }>();
  for (const row of creditBalancesResult.data ?? []) {
    if (row.note_id !== null && row.amount !== null && row.applied_amount !== null) {
      balanceByNote.set(row.note_id, { amount: Number(row.amount), applied: Number(row.applied_amount) });
    }
  }
  if (creditNotes.some((note) => !balanceByNote.has(note.id))) throw new Error("No se pudo cargar el detalle de las notas de crédito.");
  const creditByCurrency = new Map(
    (creditBalancesResult.data ?? [])
      .filter((row) => row.note_id === null && row.available_amount > 0)
      .map((row) => [row.currency, Number(row.available_amount)] as const)
  );

  const missingLinkedDocumentIds = supplierBatchDocumentIds(
    payablesResult.data ?? [],
    (documentsResult.data ?? []).map((document) => document.id)
  );
  const linkedDocumentsResult = canSeeTaxDocuments && missingLinkedDocumentIds.length
    ? await supabase
        .from("supplier_tax_documents")
        .select("id, ncf, issue_date, currency, exchange_rate, record_status, document_kind, amount_goods, amount_services, itbis_facturado, isc, other_taxes, legal_tip")
        .eq("dealer_id", dealerId)
        .eq("supplier_id", id)
        .in("id", missingLinkedDocumentIds)
    : { data: [], error: null };
  if (linkedDocumentsResult.error) throw new Error("No se pudieron cargar los documentos fiscales vinculados a las cuentas por pagar.");
  const batchTaxDocuments = [...(documentsResult.data ?? []), ...(linkedDocumentsResult.data ?? [])];

  const canPay = permissions.has("finance.supplier_payments");
  const payableIds = (payablesResult.data ?? []).map((payable) => payable.id);
  const [paymentsResult, banksResult, boxesResult] = await Promise.all([
    payableIds.length
      ? supabase
          .from("payments")
          .select("id, payable_id, date, amount, currency, method, reference, payment_batch_id", { count: "exact" })
          .eq("dealer_id", dealerId)
          .eq("record_status", "active")
          .in("payable_id", payableIds)
          .order("date", { ascending: false })
          .limit(PAYMENT_HISTORY_LIMIT)
      : Promise.resolve({ data: [], count: 0, error: null }),
    canPay ? supabase.from("bank_accounts").select("id, name, currency").eq("dealer_id", dealerId).eq("is_active", true).order("name") : Promise.resolve({ data: [], error: null }),
    canPay ? supabase.from("cash_boxes").select("id, name, currency, open_at, closed_at, is_active").eq("dealer_id", dealerId).eq("is_active", true).not("open_at", "is", null).is("closed_at", null).order("name") : Promise.resolve({ data: [], error: null })
  ]);
  if (paymentsResult.error || banksResult.error || boxesResult.error) throw new Error("No se pudieron cargar los pagos del proveedor.");

  const paymentHistoryIsPartial = supplierPaymentHistoryIsPartial(
    payablesResult.count,
    payablesResult.data?.length ?? 0,
    paymentsResult.count,
    paymentsResult.data?.length ?? 0
  );
  const settledByPayable = new Map((totalsResult.data ?? []).map((row) => [row.payable_id, Number(row.settled_amount)]));
  const payables = (payablesResult.data ?? []).map((payable) => ({
    ...payable,
    amount: Number(payable.amount),
    settled: settledByPayable.get(payable.id) ?? 0
  }));
  const balances = supplierBalancesForHistory(payables, paymentHistoryIsPartial);
  const payableLabelById = new Map(payables.map((payable) => [payable.id, payable.description ?? "Cuenta por pagar"]));
  const paymentViews: SupplierPaymentView[] = (paymentsResult.data ?? []).flatMap((payment) =>
    payment.payable_id ? [{
      id: payment.id,
      payableId: payment.payable_id,
      payableLabel: payableLabelById.get(payment.payable_id) ?? "Cuenta por pagar",
      date: payment.date,
      amount: Number(payment.amount),
      currency: payment.currency,
      method: payment.method,
      reference: payment.reference,
      batchId: payment.payment_batch_id
    }] : []
  );
  const paymentHistory = groupSupplierPayments(paymentViews, paymentHistoryIsPartial);
  const paymentHistoryDisplay = prepareSupplierPaymentHistory(paymentHistory.history, paymentHistoryIsPartial, canPay);
  const batchOptions: PayableBatchOption[] = payables
    .filter((payable) => payable.status === "open" && payable.amount - payable.settled > 0.004)
    .map((payable) => {
      const taxDocuments = batchTaxDocuments
        .filter((document) => document.record_status === "active" && document.document_kind !== "credit_note" && document.currency === payable.currency)
        .map((document) => ({ id: document.id, ncf: document.ncf, currency: document.currency, exchange_rate: Number(document.exchange_rate) }));
      return {
        id: payable.id,
        description: payable.description,
        supplier_id: supplier.id,
        supplier: supplier.name,
        currency: payable.currency,
        remaining: Math.round((payable.amount - payable.settled) * 100) / 100,
        due_date: payable.due_date,
        linked_document_id: taxDocuments.some((document) => document.id === payable.supplier_tax_document_id)
          ? payable.supplier_tax_document_id
          : null,
        taxDocuments
      };
    });
  const payableByDocument = new Map(payables.flatMap((payable) => (payable.supplier_tax_document_id ? [[payable.supplier_tax_document_id, payable] as const] : [])));
  const typeLabel = SUPPLIER_TYPES.find((type) => type.value === supplier.supplier_type)?.label ?? supplier.supplier_type;
  const expenseLabel = EXPENSE_TYPE_OPTIONS.find((type) => type.value === supplier.default_expense_type)?.label ?? null;
  const isrLabel = ISR_RETENTION_TYPE_OPTIONS.find((type) => type.value === supplier.isr_retention_type)?.label ?? null;
  const bank = bankResult.data;
  const bankTypeLabel = BANK_ACCOUNT_TYPES.find((type) => type.value === bank?.account_type)?.label ?? "";

  return (
    <div className="space-y-6">
      <PageHeader title={supplier.name} description={supplier.rnc ? `RNC o cédula ${supplier.rnc}` : "Sin RNC ni cédula registrados"} backHref="/finance/suppliers" backLabel="Proveedores" />

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2">Ficha <Badge variant={supplier.is_active ? "success" : "outline"}>{supplier.is_active ? "Activo" : "Inactivo"}</Badge></CardTitle>
          {permissions.has("finance.suppliers") ? (
            <SupplierProfileDialog
              canSeeBank={canSeeBank}
              bank={bank ? { bankName: bank.bank_name, accountNumber: bank.account_number, accountType: bank.account_type } : null}
              supplier={{
                id: supplier.id,
                name: supplier.name,
                document: supplier.rnc,
                documentType: supplier.document_type,
                supplierType: supplier.supplier_type,
                contactName: supplier.contact_name,
                phone: supplier.phone,
                phoneSecondary: supplier.phone_secondary,
                email: supplier.email,
                address: supplier.address,
                paymentTermsDays: supplier.payment_terms_days,
                defaultExpenseType: supplier.default_expense_type,
                itbisRetentionPct: supplier.itbis_retention_pct,
                isrRetentionType: supplier.isr_retention_type,
                isActive: supplier.is_active,
                isForeign: supplier.is_foreign
              }}
            />
          ) : null}
        </CardHeader>
        <CardContent className="space-y-5">
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Tipo">{typeLabel}</Field>
            <Field label="Contacto">{supplier.contact_name}</Field>
            <Field label="Teléfonos">{[supplier.phone, supplier.phone_secondary].filter(Boolean).join(" · ")}</Field>
            <Field label="Correo">{supplier.email}</Field>
            <Field label="Dirección">{supplier.address}</Field>
            <Field label="Condición de pago">{supplier.payment_terms_days === null ? null : supplier.payment_terms_days === 0 ? "De contado" : `${supplier.payment_terms_days} días`}</Field>
            <Field label="Tipo de gasto por defecto">{expenseLabel}</Field>
            <Field label="Retenciones por defecto">
              {supplier.itbis_retention_pct || supplier.isr_retention_type
                ? [supplier.itbis_retention_pct ? `ITBIS ${supplier.itbis_retention_pct} %` : null, isrLabel ? `ISR ${isrLabel}` : null].filter(Boolean).join(" · ")
                : "Ninguna"}
            </Field>
          </dl>
          <div className="rounded-md border p-3">
            <p className="mb-2 text-sm font-medium">Datos bancarios</p>
            {canSeeBank ? (
              bank ? (
                <dl className="grid gap-4 sm:grid-cols-3">
                  <Field label="Banco">{bank.bank_name}</Field>
                  <Field label="Cuenta">{bank.account_number}</Field>
                  <Field label="Tipo">{bankTypeLabel}</Field>
                </dl>
              ) : (
                <p className="text-sm text-muted-foreground">Sin datos bancarios registrados.</p>
              )
            ) : (
              <p className="text-sm text-muted-foreground">Los datos bancarios solo los ven propietario, administración, gerencia y finanzas.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Saldo pendiente</CardTitle></CardHeader>
        <CardContent>
          {paymentHistoryIsPartial ? (
            <p role="status" className="text-sm text-muted-foreground">No se muestra el total: la ficha solo cargó una parte de las cuentas por pagar o no pudo confirmar el conteo.</p>
          ) : balances.length ? (
            <p className="text-2xl font-semibold">{balances.map((balance) => fmtMoney(balance.pending, balance.currency)).join(" · ")}</p>
          ) : (
            <p className="text-sm text-muted-foreground">No debe nada: no tiene cuentas por pagar abiertas.</p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">Es la suma de lo pendiente de sus cuentas por pagar abiertas; coincide con Finanzas → Por pagar.</p>
          {creditByCurrency.size ? (
            <p className="mt-3 text-sm">
              <span className="font-medium">Crédito a favor por notas de crédito sin aplicar:</span>{" "}
              {[...creditByCurrency].map(([currency, amount]) => fmtMoney(amount, currency)).join(" · ")}
              <span className="block text-xs text-muted-foreground">No está descontado del saldo de arriba: se descuenta al aplicar la nota a una cuenta por pagar (Finanzas → Por pagar).</span>
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Facturas</CardTitle></CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>NCF</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead><span className="sr-only">Detalle</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(documentsResult.data ?? []).length ? (documentsResult.data ?? []).map((document) => {
                  const payable = payableByDocument.get(document.id);
                  const total = Number(document.amount_goods) + Number(document.amount_services) + Number(document.itbis_facturado) + Number(document.isc) + Number(document.other_taxes) + Number(document.legal_tip);
                  return (
                    <TableRow key={document.id}>
                      <TableCell>{fmtDate(document.issue_date)}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {document.ncf}
                        {document.document_kind !== "invoice" ? <Badge variant="outline" className="ml-2">{DOCUMENT_KIND_LABELS[document.document_kind as SupplierDocumentKind]}</Badge> : null}
                      </TableCell>
                      <TableCell className="text-right">{document.document_kind === "credit_note" ? `-${fmtMoney(total, document.currency)}` : fmtMoney(total, document.currency)}</TableCell>
                      <TableCell>
                        {document.record_status === "voided"
                          ? <Badge variant="outline">Anulada</Badge>
                          : document.document_kind === "credit_note"
                            ? <StatusBadge value={creditNoteStatus({ amount: balanceByNote.get(document.id)?.amount ?? total, applied: balanceByNote.get(document.id)?.applied ?? 0, recordStatus: document.record_status })} labels={CREDIT_NOTE_STATUS_LABELS} variants={CREDIT_NOTE_STATUS_VARIANTS} />
                          : payable
                            ? <StatusBadge value={payableStatusKey(payable.status, payable.settled)} labels={PAYABLE_STATUS_LABELS} variants={PAYABLE_STATUS_VARIANTS} />
                            : <span className="text-xs text-muted-foreground">Sin cuenta por pagar</span>}
                      </TableCell>
                      <TableCell>{payable || document.document_kind === "credit_note" ? <Button asChild variant="link" size="sm"><Link href={`/finance/expenses/${document.id}`}>Ver</Link></Button> : null}</TableCell>
                    </TableRow>
                  );
                }) : (
                  <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">Sin facturas registradas.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Cuentas por pagar</CardTitle></CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Descripción</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead className="text-right">Aplicado</TableHead>
                  <TableHead className="text-right">Pendiente</TableHead>
                  <TableHead>Vence</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payables.length ? payables.map((payable) => (
                  <TableRow key={payable.id}>
                    <TableCell>{payable.description ?? "-"}</TableCell>
                    <TableCell className="text-right">{fmtMoney(payable.amount, payable.currency)}</TableCell>
                    <TableCell className="text-right">{fmtMoney(payable.settled, payable.currency)}</TableCell>
                    <TableCell className="text-right">{payable.status === "open" ? fmtMoney(Math.max(payable.amount - payable.settled, 0), payable.currency) : "-"}</TableCell>
                    <TableCell>{payable.due_date ? fmtDate(payable.due_date) : "-"}</TableCell>
                    <TableCell><StatusBadge value={payableStatusKey(payable.status, payable.settled)} labels={PAYABLE_STATUS_LABELS} variants={PAYABLE_STATUS_VARIANTS} /></TableCell>
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={6} className="py-6 text-center text-sm text-muted-foreground">Sin cuentas por pagar.</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Pagos realizados</CardTitle>
          {canPay && batchOptions.length > 0 ? (
            <RecordSupplierBatchPayment
              batchId={randomUUID()}
              dealerId={dealerId}
              actorId={session.user.id}
              payables={batchOptions}
              cashBoxes={(boxesResult.data ?? []).map((box) => ({ id: box.id, name: box.name, currency: box.currency }))}
              bankAccounts={(banksResult.data ?? []).map((bank) => ({ id: bank.id, name: bank.name, currency: bank.currency }))}
              today={new Date().toISOString().slice(0, 10)}
            />
          ) : null}
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Pago</TableHead>
                  <TableHead>Método</TableHead>
                  <TableHead className="text-right">Monto</TableHead>
                  <TableHead><span className="sr-only">Acciones</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paymentHistoryDisplay.entries.length ? paymentHistoryDisplay.entries.map((entry) => entry.type === "batch" ? (
                  <Fragment key={`batch-${entry.batch.id}`}>
                    <TableRow className="bg-muted/40">
                      <TableCell>{fmtDate(entry.batch.date)}</TableCell>
                      <TableCell className="font-medium">Pago de {entry.batch.payments.length} {entry.batch.payments.length === 1 ? "factura" : "facturas"} con un solo movimiento</TableCell>
                      <TableCell>{[PAYMENT_METHOD_LABELS[entry.batch.method] ?? entry.batch.method, entry.batch.reference].filter(Boolean).join(" · ")}</TableCell>
                      <TableCell className="text-right font-medium">{entry.batch.total === null ? "—" : fmtMoney(entry.batch.total, entry.batch.currency)}</TableCell>
                      <TableCell className="text-right">{paymentHistoryDisplay.canVoidBatches ? <VoidSupplierBatchDialog batchId={entry.batch.id} /> : null}</TableCell>
                    </TableRow>
                    {entry.batch.payments.map((payment) => (
                      <TableRow key={payment.id}>
                        <TableCell />
                        <TableCell className="pl-8 text-muted-foreground">{payment.payableLabel}</TableCell>
                        <TableCell />
                        <TableCell className="text-right text-muted-foreground">{fmtMoney(payment.amount, payment.currency)}</TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                  </Fragment>
                ) : (
                  <TableRow key={`payment-${entry.payment.id}`}>
                    <TableCell>{fmtDate(entry.payment.date)}</TableCell>
                    <TableCell>{entry.payment.payableLabel}</TableCell>
                    <TableCell>{[PAYMENT_METHOD_LABELS[entry.payment.method] ?? entry.payment.method, entry.payment.reference].filter(Boolean).join(" · ")}</TableCell>
                    <TableCell className="text-right">{fmtMoney(entry.payment.amount, entry.payment.currency)}</TableCell>
                    <TableCell />
                  </TableRow>
                )) : (
                  <TableRow><TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">{paymentHistoryIsPartial ? "No se muestran lotes porque el historial cargado está incompleto." : "Sin pagos registrados."}</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          {paymentHistoryIsPartial ? <p role="status" className="mt-2 text-xs text-muted-foreground">Historial parcial: no se muestran lotes incompletos ni su total o acción de anulación.</p> : null}
          <p className="mt-2 text-xs text-muted-foreground">Un pago de varias facturas sale del banco o la caja con un solo movimiento; cada factura conserva su abono. Un pago suelto se anula desde Finanzas → Por pagar.</p>
        </CardContent>
      </Card>
    </div>
  );
}
