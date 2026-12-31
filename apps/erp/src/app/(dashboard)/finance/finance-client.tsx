"use client";

import { useState } from "react";
import Link from "next/link";
import { Button, Checkbox, Input, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { cn } from "@autiva/ui/lib/utils";
import { Plus } from "lucide-react";
import { toast } from "sonner";

// Debe coincidir con el motivo que devuelve createTransactionAction cuando el concepto no tiene cuenta.
const CONCEPT_WITHOUT_ACCOUNT_REASON = "El concepto seleccionado aún no tiene cuenta contable asignada";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { Can } from "@/components/permissions-context";
import { HelpLabel } from "@/components/help-label";
import { isMovementNoticeResolved } from "@/lib/movement-notice";
import { PAYABLE_STATUS_LABELS, PAYABLE_STATUS_VARIANTS, payableStatusKey } from "@/lib/expense-invoices";
import { payableEditability } from "@/lib/payable-edit";
import { CancelPayableDialog, EditPayableDialog } from "./payable-edit-dialogs";
import { NewSupplierDialog } from "@/components/new-supplier-dialog";
import { fmtMoney, fmtMoneyDecimal, fmtDate } from "@/lib/format";
import type { ActionResult } from "@/lib/use-toast-action";
import type { SupplierOpenPayables } from "@/lib/supplier-open-payables";
import type { MovementOriginSummary } from "@/lib/movement-origin";
import {
  CashBoxQuickActions,
  CommissionPayButton,
  PayablePaymentsDialog,
  RecordPayablePayment,
  RecordSupplierBatchPayment,
  ReceiptDialog,
  TransferDialog,
  VoidCommissionPaymentButton,
  VoidTransactionButton,
  VoidTransferButton,
  PostTransactionButton,
  AccountingAccountSelect,
  TransactionConceptSelect,
  type AccountingAccountOption,
  type BankAccountOption,
  type BranchOption,
  type CashBoxOption,
  type PayableBatchOption,
  type PayablePaymentRow,
  type SupplierTaxDocumentOption,
  type TransferOption
} from "./finance-forms";
import { createBankAccountAction, createCashBoxAction, createPayableAction, createTransactionAction, updateBankAccountAction } from "./actions";
import { NewTransactionConceptDialog } from "./new-transaction-concept-dialog";
import { SupplierAdvancesSection, type AdvancePayableOption, type SupplierAdvanceRow } from "./supplier-advances-section";
import { SupplierCreditNotesSection, type SupplierCreditNoteRow } from "./supplier-credit-notes-section";
import { SupplierPayableField } from "./supplier-payable-field";
import { compatibleTransactionConcepts, conceptFieldsForMovement, shouldPreselectConcept, type TransactionConceptOption } from "./transaction-concepts";

export interface AccountRow {
  id: string;
  name: string;
  holder_name: string | null;
  account_type: string | null;
  account_no: string | null;
  currency: string;
  balance: number;
  is_active: boolean;
  accounting_account_id: string | null;
}

export interface TxnRow {
  id: string;
  date: string;
  created_at: string;
  source: string | null;
  source_kind: "bank" | "cash" | null;
  counterparty: string | null;
  note: string | null;
  concept_name: string | null;
  amount: number;
  currency: string;
  type: string;
  document_kind?: string;
  ncf?: string | null;
  record_status: string;
  void_reason: string | null;
  origin_type: string;
  transfer_group_id: string | null;
  default_counterparty_account_id?: string | null;
  exchange_rate?: number | null;
  has_journal_entry: boolean;
  /** De dónde salió el movimiento: su documento de origen, o que lo registró una persona. */
  origin: MovementOriginSummary;
}

export interface BoxRow {
  id: string;
  name: string;
  branch: string | null;
  balance: number;
  currency: string;
  is_active: boolean;
  open_at: string | null;
  closed_at: string | null;
  opening_balance: number;
  accounting_account_id: string | null;
  adjustment_account_id: string | null;
}

export interface ReceivableRow {
  id: string;
  order_no: string | null;
  customer: string | null;
  currency: string;
  total: number;
  paid: number;
  remaining: number;
  next_due_date: string | null;
  /** Cuota a la que se aplica el próximo cobro y lo que le falta por cobrar. */
  next_installment_id: string | null;
  next_installment_remaining: number;
  status: string;
  payment_id: string;
}

export interface CommissionRow {
  id: string;
  order_no: string | null;
  sale_order_id: string | null;
  salesperson: string | null;
  rate: number;
  amount: number;
  currency: string;
  status: string;
  created_at: string;
  payment_method: string | null;
  payment_date: string | null;
  cash_box_id: string | null;
  bank_account_id: string | null;
  payment_reference: string | null;
  payment_note: string | null;
  void_reason: string | null;
}

export interface PayableRow {
  id: string;
  /** Factura 606 enlazada (factura de gasto), si la cuenta por pagar nació de una. */
  linked_document_id: string | null;
  payments: PayablePaymentRow[];
  description: string | null;
  supplier: string | null;
  supplier_id: string | null;
  amount: number;
  paid: number;
  remaining: number;
  currency: string;
  due_date: string | null;
  status: string;
  payment_id: string;
  /** Factura 606 de la que nació la cuenta; null si se registró a mano. */
  supplier_tax_document_id: string | null;
  taxDocuments: SupplierTaxDocumentOption[];
  today: string;
}

const accountColumns = (role: string, accountingAccounts: AccountingAccountOption[]): Column<AccountRow>[] => [
  { key: "name", header: "Banco", sortValue: (a) => a.name, cell: (a) => <span className="font-medium">{a.name}</span> },
  { key: "holder_name", header: "Titular", cell: (a) => a.holder_name || "-" },
  { key: "account_type", header: "Tipo de cuenta", cell: (a) => ACCOUNT_TYPE_LABELS[a.account_type ?? ""] ?? a.account_type ?? "-" },
  { key: "account_no", header: "Número", cell: (a) => <span className="font-mono text-xs">{a.account_no || "-"}</span> },
  { key: "currency", header: "Moneda", cell: (a) => <StatusBadge value={a.currency} variants={{ DOP: "default", USD: "info" }} /> },
  { key: "balance", header: "Saldo actual", className: "text-right", sortValue: (a) => a.balance, cell: (a) => <span className="font-medium">{fmtMoneyDecimal(a.balance, a.currency)}</span> },
  { key: "is_active", header: "Estado", cell: (a) => <StatusBadge value={a.is_active ? "active" : "inactive"} labels={{ active: "Activa", inactive: "Inactiva" }} variants={{ active: "success", inactive: "outline" }} /> },
  {
    key: "actions",
    header: "",
    className: "text-right",
    cell: (a) => (
      <Can permission="finance.bank_accounts">
        <FormDialog
          title="Editar cuenta bancaria"
          action={updateBankAccountAction}
          submitLabel="Guardar cuenta"
          hiddenInputs={[{ name: "account_id", value: a.id }]}
          trigger={<Button size="sm" variant="outline">Editar</Button>}
        >
          <BankAccountFields account={a} accountingAccounts={accountingAccounts} />
        </FormDialog>
      </Can>
    )
  }
];

const ACCOUNT_TYPE_LABELS: Record<string, string> = { checking: "Corriente", savings: "Ahorros", other: "Otra" };

function BankAccountFields({ account, accountingAccounts }: { account?: AccountRow; accountingAccounts: AccountingAccountOption[] }) {
  const prefix = account ? `account-${account.id}` : "account-new";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-bank`} help="Nombre de la institución bancaria donde está la cuenta.">Banco *</HelpLabel>
          <Input id={`${prefix}-bank`} name="bank_name" defaultValue={account?.name ?? ""} required />
        </div>
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-holder`} help="Persona o empresa titular de la cuenta bancaria.">Titular</HelpLabel>
          <Input id={`${prefix}-holder`} name="holder_name" defaultValue={account?.holder_name ?? ""} />
        </div>
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-number`} help="Número de cuenta que se utilizará para identificar y conciliar los movimientos.">Número de cuenta</HelpLabel>
        <Input id={`${prefix}-number`} name="account_number" defaultValue={account?.account_no ?? ""} />
      </div>
      {!account ? (
        <div className="grid gap-2">
          <HelpLabel htmlFor={`${prefix}-opening-balance`} help="Saldo existente antes de registrar movimientos en Autiva.">Saldo inicial</HelpLabel>
          <Input id={`${prefix}-opening-balance`} name="opening_balance" type="number" step="0.01" defaultValue="0" />
        </div>
      ) : null}
      <AccountingAccountSelect name="accounting_account_id" label="Cuenta contable del banco" accounts={accountingAccounts} selectedId={account?.accounting_account_id} />
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-type`} help="Clasificación de la cuenta bancaria.">Tipo de cuenta</HelpLabel>
        <Select name="account_type" defaultValue={account?.account_type ?? "checking"}>
          <SelectTrigger id={`${prefix}-type`} aria-label="Tipo de cuenta"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="checking">Corriente</SelectItem>
            <SelectItem value="savings">Ahorros</SelectItem>
            <SelectItem value="other">Otra</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-2">
        <HelpLabel htmlFor={`${prefix}-currency`} help="Moneda en la que se mantiene el saldo de la cuenta bancaria.">Moneda</HelpLabel>
        <Select name="currency" defaultValue={account?.currency ?? "DOP"}>
          <SelectTrigger id={`${prefix}-currency`} aria-label="Moneda de la cuenta"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="DOP">DOP</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
        </Select>
      </div>
      {account ? (
        <label className="flex items-center gap-2 text-sm">
          <Checkbox name="is_active" defaultChecked={account.is_active} />
          Cuenta activa para nuevos movimientos
        </label>
      ) : null}
    </div>
  );
}

const txnColumns = (role: string, accountingAccounts: AccountingAccountOption[], showPost: boolean): Column<TxnRow>[] => [
  { key: "date", header: "Fecha", sortValue: (t) => t.date, cell: (t) => <span className="whitespace-nowrap text-xs">{fmtDate(t.date)}</span> },
  {
    key: "source",
    header: "Cuenta / Caja",
    cell: (t) => (
      <span className="flex flex-col">
        <span>{t.source ?? "-"}</span>
        <span className="text-[11px] uppercase tracking-wide text-muted-foreground">{t.source_kind === "cash" ? "Caja" : t.source_kind === "bank" ? "Banco" : ""}</span>
      </span>
    )
  },
  { key: "counterparty", header: "Beneficiario", hideOnMobile: true, cell: (t) => <span className="text-muted-foreground">{t.counterparty ?? "-"}</span> },
  { key: "note", header: "Concepto", cell: (t) => <span className="flex max-w-[240px] flex-col truncate text-muted-foreground"><span>{t.note || "-"}</span>{t.concept_name ? <span className="text-[11px]">Catálogo: {t.concept_name}</span> : null}</span> },
  {
    key: "origin",
    header: "Origen",
    hideOnMobile: true,
    sortValue: (t) => t.origin.label,
    cell: (t) => t.origin.href
      ? <Link href={t.origin.href} className="whitespace-nowrap text-xs underline underline-offset-2">{t.origin.label}</Link>
      : <span className="whitespace-nowrap text-xs text-muted-foreground">{t.origin.label}</span>
  },
  {
    key: "journal",
    header: "Asiento",
    // Un movimiento automático no lleva asiento propio: lo genera su documento de origen.
    cell: (t) => (
      <StatusBadge
        value={t.has_journal_entry ? "posted" : t.origin_type === "automatic" ? "origin" : "missing"}
        variants={{ posted: "success", missing: "warning", origin: "outline" }}
        labels={{ posted: "Contabilizado", missing: "Sin asiento", origin: "En su origen" }}
      />
    )
  },
  {
    key: "amount",
    header: "Monto",
    className: "text-right",
    sortValue: (t) => t.amount,
    cell: (t) => (
      <span className={`font-medium ${t.record_status === "voided" ? "text-muted-foreground line-through" : t.type === "income" ? "text-success" : "text-destructive"}`}>
        {t.type === "income" ? "+" : "-"}{fmtMoney(t.amount, t.currency)}
      </span>
    )
  },
  {
    key: "type",
    header: "Tipo",
    sortValue: (t) => t.document_kind ?? t.type,
    cell: (t) => (
      <div className="flex flex-wrap items-center gap-1">
        <StatusBadge
          value={t.document_kind && t.document_kind !== "standard" ? t.document_kind : t.type}
          variants={{ income: "success", expense: "destructive", bank_credit: "success", bank_charge: "destructive", check: "destructive", transfer: "destructive" }}
          labels={{ income: "Ingreso", expense: "Egreso", bank_credit: "Crédito bancario", bank_charge: "Cargo bancario", check: "Cheque", transfer: "Transferencia" }}
          fallback="outline"
        />
        {t.ncf ? <span className="font-mono text-[11px] text-muted-foreground">{t.ncf}</span> : null}
      </div>
    )
  },
  {
    key: "status",
    header: "Estado",
    sortValue: (t) => t.record_status,
    cell: (t) => (
      <StatusBadge
        value={t.record_status}
        variants={{ active: "success", voided: "outline" }}
        labels={{ active: "Activo", voided: "Anulado" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (t) => (
      <Can anyOf={["finance.transactions", "finance.cash_boxes"]}>
        {t.record_status === "voided" ? (
          <span className="text-xs text-muted-foreground" title={t.void_reason ?? undefined}>Anulado</span>
        ) : showPost && !t.has_journal_entry ? (
          <PostTransactionButton
            transactionId={t.id}
            accounts={accountingAccounts}
            defaultAccountId={t.default_counterparty_account_id}
            currency={t.currency}
            exchangeRate={t.exchange_rate}
          />
        ) : t.origin_type === "transfer_leg" && t.transfer_group_id ? (
          t.type === "expense" ? <VoidTransferButton transferGroupId={t.transfer_group_id} /> : <span className="text-xs text-muted-foreground">Anulación desde la otra pata</span>
        ) : t.origin_type === "automatic" ? (
          <Button size="sm" variant="outline" disabled title="Se anula desde su operación de origen">Anular</Button>
        ) : (
          <VoidTransactionButton transactionId={t.id} />
        )}
        <Button asChild size="sm" variant="ghost">
          <Link href={`/finance/movements/${t.id}`}>Detalle</Link>
        </Button>
      </Can>
    )
  }
];

const boxColumns = (): Column<BoxRow>[] => [
  {
    key: "name",
    header: "Nombre",
    sortValue: (b) => b.name,
    cell: (b) => (
      <Link href={`/finance/cash-boxes/${b.id}`} className="font-medium text-brand hover:underline">
        {b.name}
      </Link>
    )
  },
  { key: "branch", header: "Sucursal", hideOnMobile: true, cell: (b) => <span className="text-muted-foreground">{b.branch ?? "-"}</span> },
  {
    key: "status",
    header: "Estado",
    cell: (b) => (
      <StatusBadge
        value={!b.is_active ? "inactive" : b.open_at && !b.closed_at ? "open" : "closed"}
        variants={{ open: "success", closed: "warning", inactive: "outline" }}
        labels={{ open: "Abierta", closed: "Cerrada", inactive: "Inactiva" }}
        fallback="outline"
      />
    )
  },
  { key: "balance", header: "Saldo", className: "text-right", sortValue: (b) => b.balance, cell: (b) => <span className="font-medium">{fmtMoney(b.balance, b.currency)}</span> },
  { key: "currency", header: "Moneda", cell: (b) => <StatusBadge value={b.currency} variants={{ DOP: "default", USD: "info" }} /> },
  {
    key: "action",
    header: "Acción",
    cell: (b) => (
      <Can permission="finance.cash_boxes">
        <CashBoxQuickActions
          cashBoxId={b.id}
          name={b.name}
          currency={b.currency}
          expected={b.balance}
          isOpen={Boolean(b.open_at && !b.closed_at)}
          isActive={b.is_active}
        />
      </Can>
    )
  }
];

const receivableColumns = (role: string, cashBoxes: CashBoxOption[], bankAccounts: BankAccountOption[], today: string): Column<ReceivableRow>[] => [
  { key: "customer", header: "Cliente", sortValue: (r) => r.customer ?? "", cell: (r) => <span className="font-medium">{r.customer ?? "Consumidor final"}</span> },
  {
    key: "order_no",
    header: "Orden",
    sortValue: (r) => r.order_no ?? "",
    cell: (r) => (
      <Link href={`/finance/receivables/${r.id}`} className="text-brand hover:underline">
        {r.order_no ?? "Ver cuenta"}
      </Link>
    )
  },
  { key: "total", header: "Total", className: "text-right", sortValue: (r) => r.total, cell: (r) => fmtMoney(r.total, r.currency) },
  { key: "paid", header: "Pagado", className: "text-right", sortValue: (r) => r.paid, cell: (r) => <span className="text-success">{fmtMoney(r.paid, r.currency)}</span> },
  { key: "remaining", header: "Pendiente", className: "text-right", sortValue: (r) => r.remaining, cell: (r) => <span className="text-destructive">{fmtMoney(r.remaining, r.currency)}</span> },
  { key: "next_due_date", header: "Próxima cuota", cell: (r) => (r.next_due_date ? fmtDate(r.next_due_date) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (r) => r.status,
    cell: (r) => (
      <StatusBadge
        value={r.status}
        variants={{ paid: "success", defaulted: "destructive", pending: "warning", cancelled: "outline" }}
        labels={{ active: "Activa", paid: "Pagada", defaulted: "Vencida", pending: "Pendiente", cancelled: "Cerrada" }}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Cobrar",
    cell: (r) =>
      r.status !== "paid" && r.status !== "cancelled" && r.remaining > 0 && r.next_installment_id ? (
        <Can permission="finance.receipts">
          <ReceiptDialog
            receivableId={r.id}
            amortizationId={r.next_installment_id}
            receiptId={r.payment_id}
            currency={r.currency}
            remaining={r.next_installment_remaining}
            today={today}
            cashBoxes={cashBoxes}
            bankAccounts={bankAccounts}
          />
        </Can>
      ) : (
        <span className="text-xs text-muted-foreground">{r.status === "paid" ? "Liquidado" : r.status === "cancelled" ? "Cerrada" : "No cobrable"}</span>
      )
  }
];

const commissionColumns = (
  role: string,
  cashBoxes: CashBoxOption[],
  bankAccounts: BankAccountOption[],
  today: string
): Column<CommissionRow>[] => [
  {
    key: "order_no",
    header: "Orden",
    sortValue: (c) => c.order_no ?? "",
    cell: (c) =>
      c.sale_order_id ? (
        <Link href={`/sales/${c.sale_order_id}`} className="text-brand hover:underline">
          {c.order_no ?? "Ver orden"}
        </Link>
      ) : (
        <span className="font-medium">{c.order_no ?? "-"}</span>
      )
  },
  { key: "salesperson", header: "Vendedor", sortValue: (c) => c.salesperson ?? "", cell: (c) => c.salesperson ?? "-" },
  { key: "created_at", header: "Fecha", sortValue: (c) => c.created_at, cell: (c) => <span className="whitespace-nowrap text-xs">{fmtDate(c.created_at)}</span> },
  { key: "rate", header: "Tasa", className: "text-right", cell: (c) => `${c.rate}%` },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (c) => c.amount, cell: (c) => fmtMoney(c.amount, c.currency) },
  {
    key: "status",
    header: "Estado",
    sortValue: (c) => c.status,
    cell: (c) => (
      <div className="space-y-1">
        <StatusBadge
          value={c.status}
          variants={{ paid: "success", pending: "warning" }}
          labels={{ paid: "Pagada", pending: "Pendiente" }}
          fallback="outline"
        />
        {c.status === "paid" && c.payment_date ? (
          <div className="text-[11px] text-muted-foreground">
            {fmtDate(c.payment_date)}{c.payment_reference ? ` · Ref. ${c.payment_reference}` : ""}
          </div>
        ) : null}
        {c.status === "pending" && c.void_reason ? (
          <div className="text-[11px] text-destructive">Último pago anulado: {c.void_reason}</div>
        ) : null}
      </div>
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (c) =>
      c.status !== "paid" ? (
        <Can permission="finance.commissions">
          <CommissionPayButton
            commission={c}
            cashBoxes={cashBoxes}
            bankAccounts={bankAccounts}
            today={today}
          />
        </Can>
      ) : (
        <Can permission="finance.commissions">
          <VoidCommissionPaymentButton commission={c} cashBoxes={cashBoxes} />
        </Can>
      )
  }
];

const payableColumns = (role: string, cashBoxes: CashBoxOption[], bankAccounts: BankAccountOption[], suppliers: { id: string; name: string }[]): Column<PayableRow>[] => [
  { key: "description", header: "Descripción", cell: (p) => <span className="max-w-[260px] truncate">{p.description}</span> },
  { key: "supplier", header: "Proveedor", cell: (p) => <span className="text-muted-foreground">{p.supplier ?? "-"}</span> },
  { key: "amount", header: "Monto", className: "text-right", sortValue: (p) => p.amount, cell: (p) => fmtMoney(p.amount, p.currency) },
  { key: "paid", header: "Aplicado", className: "text-right", sortValue: (p) => p.paid, cell: (p) => fmtMoney(p.paid, p.currency) },
  { key: "remaining", header: "Pendiente", className: "text-right", sortValue: (p) => p.remaining, cell: (p) => fmtMoney(p.remaining, p.currency) },
  { key: "due_date", header: "Vence", cell: (p) => (p.due_date ? fmtDate(p.due_date) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (p) => p.status,
    cell: (p) => (
      <StatusBadge
        value={payableStatusKey(p.status, p.paid)}
        variants={PAYABLE_STATUS_VARIANTS}
        labels={PAYABLE_STATUS_LABELS}
        fallback="outline"
      />
    )
  },
  {
    key: "action",
    header: "Acción",
    cell: (p) => {
      const isOpen = p.status !== "paid" && p.status !== "cancelled" && p.remaining > 0;
      const editability = payableEditability({ status: p.status, paid: p.paid, supplierTaxDocumentId: p.supplier_tax_document_id });
      return (
        <div className="flex flex-wrap items-center gap-1">
            {isOpen ? (
              <>
                <Can permission="finance.supplier_payments">
                <RecordPayablePayment
                  payableId={p.id}
                  paymentId={p.payment_id}
                  currency={p.currency}
                  remaining={p.remaining}
                  today={p.today}
                  documents={p.taxDocuments}
                  cashBoxes={cashBoxes}
                  bankAccounts={bankAccounts}
                  linkedDocumentId={p.linked_document_id}
                />
                </Can>
                <Can permission="finance.payment_requests">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/finance/payment-requests?payable_id=${p.id}`}>Solicitar pago</Link>
                  </Button>
                </Can>
              </>
            ) : (
              <span className="text-xs text-muted-foreground">{p.status === "cancelled" ? "Cancelada" : "Pagado"}</span>
            )}
            {isOpen && editability.editable ? (
              <Can permission="finance.payables">
                <EditPayableDialog
                  payable={{ id: p.id, description: p.description, amount: p.amount, currency: p.currency, due_date: p.due_date, supplier_id: p.supplier_id }}
                  suppliers={suppliers}
                />
                <CancelPayableDialog payableId={p.id} />
              </Can>
            ) : null}
            {p.payments.length > 0 ? (
              <PayablePaymentsDialog payments={p.payments} remainingLabel={`Pendiente ${fmtMoney(p.remaining, p.currency)}`} />
            ) : null}
          </div>
      );
    }
  }
];

/** Aviso cuando un listado trae más filas que el tope: se muestran las más recientes. */
function ListCapNotice({ truncated, cap, noun, hint }: { truncated: boolean; cap: number; noun: string; hint?: string }) {
  if (!truncated) return null;
  return (
    <p role="status" className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm">
      Se muestran los {cap.toLocaleString("es-DO")} {noun} más recientes. Los anteriores no aparecen en esta lista.{hint ? ` ${hint}` : ""}
    </p>
  );
}

export function FinanceClient({
  accounts,
  txns,
  boxes,
  receivables,
  payables,
  advances,
  advancePayables,
  creditNotes,
  newAdvanceId,
  batchPayables,
  batchId,
  batchDealerId,
  batchActorId,
  commissions,
  accountingAccounts,
  concepts: initialConcepts,
  costCenters,
  supplierOptions,
  supplierPayables = [],
  initialTab = "accounts",
  movementOrigin,
  movementBankAccountId,
  branches,
  cashBoxOptions,
  bankAccountOptions,
  transferOptions,
  today,
  role,
  truncated,
  listCap,
  pendingPaymentRequestsCount = 0,
  hasConceptApprover = true
}: {
  accounts: AccountRow[];
  txns: TxnRow[];
  boxes: BoxRow[];
  receivables: ReceivableRow[];
  payables: PayableRow[];
  advances: SupplierAdvanceRow[];
  advancePayables: AdvancePayableOption[];
  creditNotes: SupplierCreditNoteRow[];
  newAdvanceId: string;
  /** Cuentas por pagar abiertas con proveedor, para pagar varias con un solo pago. */
  batchPayables: PayableBatchOption[];
  /** Clave del próximo pago en lote: un reintento del mismo envío no lo duplica. */
  batchId: string;
  batchDealerId: string;
  batchActorId: string;
  commissions: CommissionRow[];
  accountingAccounts: AccountingAccountOption[];
  concepts: TransactionConceptOption[];
  costCenters: { id: string; name: string }[];
  supplierOptions: { id: string; name: string }[];
  /** Proveedores con sus cuentas por pagar abiertas: avisan al registrar un egreso a un proveedor. */
  supplierPayables?: SupplierOpenPayables[];
  /** Pestaña con la que abre Finanzas (por ejemplo `?tab=payables`). */
  initialTab?: string;
  movementOrigin: string;
  movementBankAccountId: string;
  branches: BranchOption[];
  cashBoxOptions: CashBoxOption[];
  bankAccountOptions: BankAccountOption[];
  transferOptions: TransferOption[];
  today: string;
  role: string;
  /** Listados que traen más filas que el tope: solo se cargan las más recientes. */
  truncated: { transactions: boolean; receivables: boolean; payables: boolean };
  listCap: number;
  pendingPaymentRequestsCount?: number;
  /** Hay al menos un contador designado para aprobar cuentas de conceptos (Contabilidad › Conceptos). */
  hasConceptApprover?: boolean;
}) {
  const [commissionFilter, setCommissionFilter] = useState<"pending" | "paid" | "all">("pending");
  const [onlyUnposted, setOnlyUnposted] = useState(false);
  const [concepts, setConcepts] = useState(initialConcepts);
  const [movementSource, setMovementSource] = useState("");
  const movementCurrency = transferOptions.find((option) => option.value === movementSource)?.currency;
  const [movementDocumentKind, setMovementDocumentKind] = useState<"standard" | "bank_charge" | "bank_credit">("standard");
  // Sin tipo por defecto: quien registra elige a conciencia si entra o sale dinero.
  const [movementType, setMovementType] = useState<"income" | "expense" | "">("");
  const [selectedConceptId, setSelectedConceptId] = useState("");
  const [conceptDialogOpen, setConceptDialogOpen] = useState(false);
  const [movementNotice, setMovementNotice] = useState("");
  const [movementSupplierId, setMovementSupplierId] = useState("");
  const [movementCounterparty, setMovementCounterparty] = useState("");
  // Se guardó sin asiento porque el concepto no tiene cuenta: el aviso ofrece los dos caminos para resolverlo.
  const [conceptWithoutAccount, setConceptWithoutAccount] = useState(false);
  // Movimiento que originó el aviso y si quedó contabilizado: el aviso de «sin asiento» se retira cuando se resuelve.
  const [movementNoticeTransactionId, setMovementNoticeTransactionId] = useState("");
  const [movementNoticePosted, setMovementNoticePosted] = useState(false);
  const conceptFields = conceptFieldsForMovement(movementSource.startsWith("bank:") ? "bank" : movementSource.startsWith("cash:") ? "cash" : "", movementType);
  const selectedConceptHasAccount = Boolean(concepts.find((concept) => concept.id === selectedConceptId)?.account_id);
  const compatibleConcepts = compatibleTransactionConcepts(
    concepts,
    movementSource.startsWith("bank:") ? "bank" : movementSource.startsWith("cash:") ? "cash" : "",
    movementType
  );
  const createMovement = async (previous: ActionResult, formData: FormData): Promise<ActionResult> => {
    const result = await createTransactionAction(previous, formData) as ActionResult & {
      transactionId?: string;
      posted?: boolean;
      postingReason?: string;
    };
    if (result.success && result.transactionId) {
      // El mensaje del servidor ya dice por qué quedó sin asiento; no se reescribe ni se muestra el UUID.
      setMovementNotice(result.posted === true ? "Movimiento guardado y contabilizado." : result.success);
      setMovementNoticeTransactionId(result.transactionId);
      setMovementNoticePosted(result.posted === true);
      setConceptWithoutAccount(result.posted === false && result.postingReason === CONCEPT_WITHOUT_ACCOUNT_REASON);
    }
    return result;
  };
  const noticeTransaction = txns.find((transaction) => transaction.id === movementNoticeTransactionId);
  const movementNoticeResolved = isMovementNoticeResolved({ posted: movementNoticePosted }, noticeTransaction);
  const visibleCommissions = commissionFilter === "all" ? commissions : commissions.filter((c) => c.status === commissionFilter);
  // «Nuevo proveedor» se monta fuera del formulario de la cuenta por pagar (ver NewSupplierDialog).
  const [supplierDialogOpen, setSupplierDialogOpen] = useState(false);
  const [createdSuppliers, setCreatedSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [payableSupplierId, setPayableSupplierId] = useState("");
  const selectableSuppliers = [
    ...supplierOptions,
    ...createdSuppliers.filter((created) => !supplierOptions.some((supplier) => supplier.id === created.id))
  ];
  const visibleTransactions = onlyUnposted
    ? txns.filter((transaction) => transaction.record_status !== "voided" && ["legacy", "manual", "audit_adjustment"].includes(transaction.origin_type) && !transaction.has_journal_entry)
    : txns;

  return (
    <>
    <Tabs defaultValue={initialTab}>
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1">
        <TabsTrigger value="accounts">Bancos</TabsTrigger>
        <TabsTrigger value="transactions">Movimientos</TabsTrigger>
        <TabsTrigger value="cashboxes">Cajas</TabsTrigger>
        <TabsTrigger value="receivables">Por cobrar</TabsTrigger>
        <TabsTrigger value="payables">Por pagar</TabsTrigger>
        <TabsTrigger value="commissions">Comisiones</TabsTrigger>
      </TabsList>

      <TabsContent value="accounts" className="space-y-4">
        <DataTable
          data={accounts}
          columns={accountColumns(role, accountingAccounts)}
          searchKeys={["name", "holder_name", "account_no"]}
          searchPlaceholder="Buscar cuenta…"
          emptyTitle="Sin cuentas bancarias"
          pageSize={10}
          toolbar={
            <Can permission="finance.bank_accounts">
              <FormDialog
                title="Nueva cuenta bancaria"
                action={createBankAccountAction}
                submitLabel="Crear cuenta"
                trigger={<Button><Plus /> Nueva cuenta</Button>}
              >
                <BankAccountFields accountingAccounts={accountingAccounts} />
              </FormDialog>
            </Can>
          }
        />
      </TabsContent>

      <TabsContent value="transactions" className="space-y-4">
        <form action="/finance" method="get" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="tab" value="transactions" />
          <label className="grid gap-1 text-sm">
            Origen
            <select name="origin" defaultValue={movementOrigin} className="h-9 rounded-md border bg-background px-2">
              <option value="all">Todos</option>
              <option value="bank">Banco</option>
              <option value="cash">Caja</option>
            </select>
          </label>
          <label className="grid gap-1 text-sm">
            Cuenta bancaria (solo Banco)
            <select name="bank_account_id" defaultValue={movementBankAccountId} className="h-9 rounded-md border bg-background px-2">
              <option value="">Todas</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </label>
          <Button type="submit" variant="outline" size="sm">Filtrar movimientos</Button>
        </form>
        <ListCapNotice truncated={truncated.transactions} cap={listCap} noun="movimientos" />
        {movementNotice && !movementNoticeResolved ? (
          <div
            role="status"
            className={cn(
              "space-y-2 rounded-md border px-3 py-2 text-sm",
              movementNoticePosted ? "border-success/30 bg-success/10 text-success" : "border-warning/40 bg-warning/10"
            )}
          >
            <p>{movementNotice}</p>
            {conceptWithoutAccount ? (
              <>
                <div className="flex flex-wrap gap-3 text-xs">
                  <Link href="/accounting/concepts" className="font-medium underline underline-offset-2">Proponer cuenta</Link>
                  <button
                    type="button"
                    className="font-medium underline underline-offset-2"
                    onClick={() => setOnlyUnposted(true)}
                  >
                    Contabilizar ahora
                  </button>
                </div>
                {!hasConceptApprover ? (
                  <p role="alert" className="text-xs font-medium text-destructive">
                    No hay un contador designado para aprobar cuentas de conceptos: la propuesta no tendrá quién la apruebe.
                    Pide a un administrador que lo designe en Contabilidad › Conceptos.
                  </p>
                ) : null}
              </>
            ) : null}
          </div>
        ) : null}
        <DataTable
          data={visibleTransactions}
          columns={txnColumns(role, accountingAccounts, onlyUnposted)}
          searchKeys={["source", "note", "counterparty", "type"]}
          emptyTitle="Sin movimientos"
          pageSize={10}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
              <Select value={onlyUnposted ? "missing" : "all"} onValueChange={(value) => setOnlyUnposted(value === "missing")}>
                <SelectTrigger className="w-44" aria-label="Filtrar movimientos por asiento"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos los movimientos</SelectItem>
                  <SelectItem value="missing">Sin asiento</SelectItem>
                </SelectContent>
              </Select>
              {onlyUnposted ? <span className="text-xs text-muted-foreground">{visibleTransactions.length} movimiento(s) sin asiento</span> : null}
            <Can anyOf={["finance.transactions", "finance.cash_boxes"]}>
              <div className="flex flex-wrap gap-2">
                <FormDialog
                  title="Nuevo movimiento"
                  description="Registra un ingreso o egreso en una cuenta bancaria o caja."
                  action={createMovement}
                  submitLabel="Registrar movimiento"
                  onOpenChange={(open) => {
                    if (!open) return;
                    // Cada movimiento parte en blanco: no hereda la cuenta, la clase ni el tipo del anterior.
                    setMovementNotice("");
                    setMovementNoticeTransactionId("");
                    setMovementNoticePosted(false);
                    setMovementSource("");
                    setMovementDocumentKind("standard");
                    setMovementType("");
                    setMovementSupplierId("");
                    setMovementCounterparty("");
                    setSelectedConceptId("");
                  }}
                  trigger={<Button><Plus /> Nuevo movimiento</Button>}
                >
                  <div className="space-y-3">
                    <div className="grid gap-2">
                      <HelpLabel help="Cuenta bancaria o caja afectada. Las cajas deben estar abiertas.">Cuenta o caja *</HelpLabel>
                      <Select name="source" value={movementSource} onValueChange={(value) => {
                        setMovementSource(value);
                        if (!value.startsWith("bank:") && movementDocumentKind !== "standard") {
                          setMovementDocumentKind("standard");
                        }
                        if (!compatibleTransactionConcepts(concepts, value.startsWith("bank:") ? "bank" : value.startsWith("cash:") ? "cash" : "", movementType).some((concept) => concept.id === selectedConceptId)) setSelectedConceptId("");
                      }} required>
                        <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
                        <SelectContent>
                          {transferOptions.length ? transferOptions.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>) : <SelectEmpty>Crea una cuenta o abre una caja antes de registrar movimientos.</SelectEmpty>}
                        </SelectContent>
                      </Select>
                    </div>
                    {movementSource.startsWith("bank:") ? (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="grid gap-2">
                          <HelpLabel help="Usa Cargo o Crédito bancario para comisiones, intereses o notas de débito/crédito del banco.">Clase de movimiento</HelpLabel>
                          <Select
                            name="document_kind"
                            value={movementDocumentKind}
                            onValueChange={(value) => {
                              const kind = value as "standard" | "bank_charge" | "bank_credit";
                              setMovementDocumentKind(kind);
                              const nextType = kind === "bank_charge" ? "expense" : kind === "bank_credit" ? "income" : movementType;
                              setMovementType(nextType);
                              if (!compatibleTransactionConcepts(concepts, "bank", nextType).some((concept) => concept.id === selectedConceptId)) setSelectedConceptId("");
                            }}
                          >
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="standard">Movimiento estándar</SelectItem>
                              <SelectItem value="bank_charge">Cargo bancario (egreso)</SelectItem>
                              <SelectItem value="bank_credit">Crédito bancario (ingreso)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="grid gap-2">
                          <HelpLabel htmlFor="tx-ncf" help="NCF opcional del comprobante emitido o recibido del banco.">NCF (opcional)</HelpLabel>
                          <Input id="tx-ncf" name="ncf" placeholder="Ej. B0100000001" maxLength={30} />
                        </div>
                        {movementDocumentKind === "bank_charge" ? (
                          <div className="col-span-2 grid gap-2">
                            <HelpLabel htmlFor="tx-charge-type" help="Clasifica el cargo bancario para asignarle su cuenta contable y verlo separado en el listado.">Tipo de cargo bancario</HelpLabel>
                            <Select name="bank_charge_type" defaultValue="tax_015">
                              <SelectTrigger id="tx-charge-type"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                <SelectItem value="tax_015">Impuesto 0.15 %</SelectItem>
                                <SelectItem value="bank_fee">Comisión bancaria</SelectItem>
                                <SelectItem value="other_charge">Otro cargo</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                        ) : null}
                      </div>
                    ) : <input type="hidden" name="document_kind" value="standard" />}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="grid gap-2">
                        <HelpLabel help="Ingreso: entra dinero. Egreso: sale dinero.">Tipo *</HelpLabel>
                        {movementDocumentKind !== "standard" ? <input type="hidden" name="type" value={movementType} /> : null}
                        <Select name="type" value={movementType} disabled={movementDocumentKind !== "standard"} required onValueChange={(value) => {
                          const type = value as "income" | "expense";
                          setMovementType(type);
                          if (!compatibleTransactionConcepts(concepts, movementSource.startsWith("bank:") ? "bank" : movementSource.startsWith("cash:") ? "cash" : "", type).some((concept) => concept.id === selectedConceptId)) setSelectedConceptId("");
                        }}>
                          <SelectTrigger aria-label="Tipo de movimiento"><SelectValue placeholder="Selecciona" /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="income">Ingreso (entrada)</SelectItem>
                            <SelectItem value="expense">Egreso (salida)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="grid gap-2">
                        <HelpLabel htmlFor="tx-amount" help="Valor del movimiento en la moneda de la cuenta o caja.">Monto *</HelpLabel>
                        <Input id="tx-amount" name="amount" type="number" min={0.01} step="0.01" required />
                      </div>
                    </div>
                    {movementType === "expense" && movementDocumentKind === "standard" ? (
                      <SupplierPayableField
                        id="tx-supplier"
                        suppliers={supplierPayables}
                        value={movementSupplierId}
                        onChange={(supplier) => {
                          setMovementSupplierId(supplier?.id ?? "");
                          if (supplier) setMovementCounterparty(supplier.name.slice(0, 120));
                        }}
                      />
                    ) : null}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="grid gap-2">
                        <HelpLabel htmlFor="tx-date" help="Fecha en que ocurrió el movimiento.">Fecha *</HelpLabel>
                        <Input id="tx-date" name="date" type="date" defaultValue={today} required />
                      </div>
                      <div className="grid gap-2">
                        <HelpLabel htmlFor="tx-counterparty" help="Persona, proveedor o cliente relacionado con el movimiento.">Beneficiario</HelpLabel>
                        <Input id="tx-counterparty" name="counterparty" value={movementCounterparty} onChange={(event) => setMovementCounterparty(event.target.value)} maxLength={120} />
                      </div>
                    </div>
                    {movementCurrency === "USD" ? (
                      <div className="grid gap-2">
                        <HelpLabel htmlFor="tx-exchange-rate" help="Pesos dominicanos por cada dólar el día del movimiento. Sin ella no se puede generar el asiento en pesos.">Tasa DOP por USD *</HelpLabel>
                        <Input id="tx-exchange-rate" name="exchange_rate" type="number" min="0.000001" step="0.000001" required />
                      </div>
                    ) : null}
                    <div className="grid gap-2">
                      <HelpLabel help="Centro de costo al que se imputa el movimiento.">Centro de costo</HelpLabel>
                      <Select name="cost_center_id">
                        <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
                        <SelectContent>
                          {costCenters.length ? costCenters.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>) : <SelectEmpty>No hay centros de costo configurados.</SelectEmpty>}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="tx-note" help="Descripción breve que permite identificar el motivo del movimiento.">Concepto</HelpLabel>
                      <Input id="tx-note" name="note" maxLength={500} />
                    </div>
                    <TransactionConceptSelect
                      concepts={compatibleConcepts}
                      accounts={accountingAccounts}
                      value={selectedConceptId}
                      onChange={setSelectedConceptId}
                      onCreate={() => {
                        // El concepto nace con el ámbito y el sentido del movimiento: sin cuenta y tipo no hay con qué crearlo.
                        if (!movementSource || !movementType) {
                          toast.error("Elige primero la cuenta o caja y el tipo del movimiento");
                          return;
                        }
                        setConceptDialogOpen(true);
                      }}
                    />
                    {!selectedConceptHasAccount ? (
                      <AccountingAccountSelect
                        name="counterparty_account_id"
                        label="Contrapartida contable"
                        accounts={accountingAccounts}
                        hint={selectedConceptId
                          ? "El concepto no tiene cuenta contable: elige aquí la contrapartida para contabilizar este movimiento, o déjala vacía para guardarlo «Sin asiento»."
                          : "Opcional. Si queda vacía, el movimiento se guardará como «Sin asiento»."}
                      />
                    ) : null}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="grid gap-2"><HelpLabel htmlFor="tx-document-number" help="Número de factura, recibo u otro documento de respaldo.">Número de documento</HelpLabel><Input id="tx-document-number" name="document_number" maxLength={100} /></div>
                      <div className="grid gap-2"><HelpLabel htmlFor="tx-reference" help="Referencia bancaria u otro identificador externo.">Referencia</HelpLabel><Input id="tx-reference" name="reference" maxLength={200} /></div>
                    </div>
                  </div>
                </FormDialog>
                <NewTransactionConceptDialog
                  open={conceptDialogOpen}
                  onOpenChange={setConceptDialogOpen}
                  scope={conceptFields.scope}
                  direction={conceptFields.direction}
                  accounts={accountingAccounts}
                  onCreated={(concept) => {
                    setConcepts((current) => [...current.filter((item) => item.id !== concept.id), concept]);
                    const source = movementSource.startsWith("bank:") ? "bank" : movementSource.startsWith("cash:") ? "cash" : "";
                    if (shouldPreselectConcept(concept, source, movementType)) setSelectedConceptId(concept.id);
                  }}
                />
                <TransferDialog options={transferOptions} today={today} />
                <Button asChild variant="outline" size="sm">
                  <Link href="/finance/payment-requests">
                    Solicitudes de pago{pendingPaymentRequestsCount > 0 ? ` (${pendingPaymentRequestsCount})` : ""}
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/finance/documents">Cheques y transferencias</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/finance/charges">Cargos bancarios</Link>
                </Button>
              </div>
            </Can>
            </div>
          }
        />
      </TabsContent>

      <TabsContent value="cashboxes" className="space-y-4">
        <DataTable
          data={boxes}
          columns={boxColumns()}
          searchKeys={["name", "branch"]}
          emptyTitle="Sin cajas"
          pageSize={10}
          toolbar={
            <Can permission="finance.cash_boxes">
              <FormDialog
                title="Nueva caja"
                description="La caja se crea abierta con su saldo inicial."
                action={createCashBoxAction}
                submitLabel="Crear caja"
                trigger={<Button><Plus /> Nueva caja</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <HelpLabel htmlFor="cb-name" help="Nombre para identificar la caja, por ejemplo Caja principal o Caja de recepción.">Nombre *</HelpLabel>
                    <Input id="cb-name" name="name" defaultValue="Caja principal" required />
                  </div>
                  <div className="grid gap-2">
                    <HelpLabel help="Sucursal a la que pertenece la caja.">Sucursal</HelpLabel>
                    <Select name="branch_id" defaultValue={branches.find((b) => b.is_main)?.id ?? branches[0]?.id ?? "__none"}>
                      <SelectTrigger><SelectValue placeholder="Ninguna" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none">Sin sucursal</SelectItem>
                        {branches.length ? branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>) : <SelectEmpty>No hay sucursales configuradas.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                      <HelpLabel htmlFor="cb-balance" help="Efectivo con el que inicia la caja.">Saldo inicial</HelpLabel>
                      <Input id="cb-balance" name="balance" type="number" min={0} step="0.01" defaultValue={0} />
                    </div>
                    <div className="grid gap-2">
                      <HelpLabel help="Moneda en la que se administra el saldo de la caja.">Moneda</HelpLabel>
                      <Select name="currency" defaultValue="DOP">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <AccountingAccountSelect name="accounting_account_id" label="Cuenta contable de caja" accounts={accountingAccounts} />
                  <AccountingAccountSelect name="adjustment_account_id" label="Cuenta de ajuste de arqueo" accounts={accountingAccounts} hint="Para sobrantes/faltantes de arqueo." />
                </div>
              </FormDialog>
            </Can>
          }
        />
      </TabsContent>

      <TabsContent value="receivables" className="space-y-4">
        <ListCapNotice truncated={truncated.receivables} cap={listCap} noun="cuentas por cobrar" hint="Consúltalas en Reportes › Cuentas por cobrar." />
        <DataTable
          data={receivables}
          columns={receivableColumns(role, cashBoxOptions, bankAccountOptions, today)}
          emptyTitle="Sin cuentas por cobrar"
          pageSize={10}
        />
      </TabsContent>

      <TabsContent value="payables" className="space-y-4">
        <ListCapNotice truncated={truncated.payables} cap={listCap} noun="cuentas por pagar" hint="Consúltalas en Reportes › Cuentas por pagar." />
        <DataTable
          data={payables}
          columns={payableColumns(role, cashBoxOptions, bankAccountOptions, selectableSuppliers)}
          searchKeys={["description", "supplier"]}
          emptyTitle="Sin cuentas por pagar"
          pageSize={10}
          toolbar={
            <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline"><Link href="/finance/expenses">Facturas de gasto</Link></Button>
            <Button asChild variant="outline"><Link href="/finance/suppliers">Proveedores</Link></Button>
            <Can permission="finance.supplier_payments">
              <RecordSupplierBatchPayment
                batchId={batchId}
                dealerId={batchDealerId}
                actorId={batchActorId}
                payables={batchPayables}
                cashBoxes={cashBoxOptions}
                bankAccounts={bankAccountOptions}
                today={today}
              />
            </Can>
            <Can permission="finance.payables">
              <FormDialog
                title="Nueva cuenta por pagar"
                action={createPayableAction}
                submitLabel="Registrar cuenta"
                onSuccess={() => setPayableSupplierId("")}
                trigger={<Button><Plus /> Nueva cuenta por pagar</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="pa-desc" help="Detalle de la deuda, factura o compromiso que queda pendiente de pago.">Descripción *</HelpLabel>
                    <Input id="pa-desc" name="description" required />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="pa-amount" help="Monto total pendiente de pago en la moneda seleccionada.">Monto *</HelpLabel>
                      <Input id="pa-amount" name="amount" type="number" min={1} step="0.01" required />
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel help="Moneda en la que se debe pagar la cuenta.">Moneda</HelpLabel>
                      <Select name="currency" defaultValue="DOP">
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOP">DOP</SelectItem>
                          <SelectItem value="USD">USD</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="pa-due" help="Fecha en que vence el compromiso de pago.">Vence</HelpLabel>
                    <Input id="pa-due" name="due_date" type="date" />
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel help="Proveedor al que se le debe el monto. Es opcional para gastos sin proveedor asociado.">Proveedor</HelpLabel>
                    <Select name="supplier_id" value={payableSupplierId} onValueChange={setPayableSupplierId}>
                      <SelectTrigger><SelectValue placeholder="Ninguno" /></SelectTrigger>
                      <SelectContent>
                        {selectableSuppliers.length ? selectableSuppliers.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>) : <SelectEmpty>No hay proveedores registrados.</SelectEmpty>}
                      </SelectContent>
                    </Select>
                    <Button type="button" variant="link" size="sm" className="h-auto justify-start p-0" onClick={() => setSupplierDialogOpen(true)}>
                      ¿No está en la lista? Crear un proveedor
                    </Button>
                  </div>
                  <div className="flex items-start gap-2 rounded-md border p-3">
                    <input id="pa-609" name="is_609_reportable" type="checkbox" className="mt-0.5 h-4 w-4 rounded border-primary" />
                    <HelpLabel htmlFor="pa-609" help="Marca únicamente pagos por servicios prestados por proveedores no residentes. Las compras de mercancías del exterior no pertenecen al 609.">
                      Servicio del exterior sujeto al 609
                    </HelpLabel>
                  </div>
                </div>
              </FormDialog>
            </Can>
            </div>
          }
        />
        <SupplierAdvancesSection
          role={role}
          advances={advances}
          payables={advancePayables}
          suppliers={supplierOptions}
          cashBoxes={cashBoxOptions}
          bankAccounts={bankAccountOptions}
          newAdvanceId={newAdvanceId}
          today={today}
        />
        <SupplierCreditNotesSection role={role} notes={creditNotes} payables={advancePayables} today={today} />
      </TabsContent>

      <TabsContent value="commissions" className="space-y-4">
        <DataTable
          data={visibleCommissions}
          columns={commissionColumns(role, cashBoxOptions, bankAccountOptions, today)}
          searchKeys={["salesperson", "order_no"]}
          searchPlaceholder="Buscar vendedor u orden…"
          emptyTitle={commissionFilter === "pending" ? "Sin comisiones pendientes" : "Sin comisiones"}
          pageSize={10}
          toolbar={
            <Select value={commissionFilter} onValueChange={(value) => setCommissionFilter(value as "pending" | "paid" | "all")}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pendientes</SelectItem>
                <SelectItem value="paid">Pagadas</SelectItem>
                <SelectItem value="all">Todas</SelectItem>
              </SelectContent>
            </Select>
          }
        />
      </TabsContent>
    </Tabs>
    <NewSupplierDialog
      open={supplierDialogOpen}
      onOpenChange={setSupplierDialogOpen}
      onSelected={(supplier) => {
        setCreatedSuppliers((current) => (current.some((c) => c.id === supplier.id) ? current : [...current, { id: supplier.id, name: supplier.name }]));
        setPayableSupplierId(supplier.id);
      }}
    />
    </>
  );
}
