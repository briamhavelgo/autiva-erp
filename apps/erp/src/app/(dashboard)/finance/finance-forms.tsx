"use client";

import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import {
  closeCashBoxAction,
  openCashBoxAction,
  payCommissionAction,
  registerSupplierPayablePaymentAction,
  registerReceiptAction,
  postTransactionAction,
  toggleCashBoxActiveAction,
  transferFundsAction,
  updateCashBoxAction,
  voidReceiptAction,
  voidSupplierPaymentAction,
  voidTransactionAction,
  voidTransferAction
} from "./actions";
import { fmtDate, fmtMoney } from "@/lib/format";
import { receiptDestination, type ReceiptMethod } from "@/lib/receivable-receipt";
import { receiptAmountSuggestion, receiptCashLimit } from "@/lib/receivable-payment-amount";
import { MAX_RECEIPT_LINES, newReceiptLineAmount, receiptLinesRemaining, receiptLinesTotal } from "@/lib/receivable-receipt-lines";
import { BANK_TRANSFER_KINDS, ISR_RETENTION_TYPES, PAYMENT_FORMS } from "@/lib/supplier-payment";
import { useToastAction } from "@/lib/use-toast-action";
import type { TransactionConceptOption } from "./transaction-concepts";

export interface SupplierTaxDocumentOption {
  id: string;
  ncf: string;
  currency: string;
  exchange_rate: number;
}

export interface CashBoxOption {
  id: string;
  name: string;
  currency: string;
}

export interface TransferOption {
  value: string;
  label: string;
  currency: string;
}

export interface AccountingAccountOption {
  id: string;
  code: string;
  name: string;
}

export function TransactionConceptSelect({
  concepts,
  accounts,
  value,
  onChange,
  onCreate
}: {
  concepts: TransactionConceptOption[];
  accounts: AccountingAccountOption[];
  value: string;
  onChange: (id: string) => void;
  onCreate: () => void;
}) {
  const selected = concepts.find((concept) => concept.id === value);
  const counterparty = selected?.account_id ? accounts.find((account) => account.id === selected.account_id) : null;

  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label>Concepto contable</Label>
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>Nuevo concepto</Button>
      </div>
      <Select name="conceptId" value={value || "__none"} onValueChange={(id) => onChange(id === "__none" ? "" : id)}>
        <SelectTrigger><SelectValue placeholder="Sin concepto" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none">Sin concepto</SelectItem>
          {concepts.map((concept) => <SelectItem key={concept.id} value={concept.id}>{concept.name}</SelectItem>)}
          {!concepts.length ? <SelectEmpty>No hay conceptos compatibles.</SelectEmpty> : null}
        </SelectContent>
      </Select>
      {selected ? (
        <p className="text-xs text-muted-foreground">
          Contrapartida: {counterparty ? `${counterparty.code} · ${counterparty.name}` : "Sin asiento"}
        </p>
      ) : null}
    </div>
  );
}

export interface BranchOption {
  id: string;
  name: string;
  is_main: boolean;
}

export interface BankAccountOption {
  id: string;
  name: string;
  currency: string;
}

export interface PayablePaymentRow {
  id: string;
  date: string;
  amount: number;
  currency: string;
  method: string;
  reference: string | null;
  source: string | null;
  itbis_retained: number;
  isr_retained: number;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  check: "Cheque",
  card: "Tarjeta",
  credit: "Crédito",
  barter: "Permuta",
  credit_note: "Nota de crédito",
  mixed: "Mixto"
};

export function RecordPayablePayment({
  payableId,
  paymentId,
  currency,
  remaining,
  today,
  documents,
  cashBoxes,
  bankAccounts,
  linkedDocumentId
}: {
  payableId: string;
  paymentId: string;
  currency: string;
  remaining: number;
  today: string;
  documents: SupplierTaxDocumentOption[];
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
  /** Factura 606 enlazada a esta cuenta por pagar (factura de gasto): se propone sola. */
  linkedDocumentId: string | null;
}) {
  const [paymentForm, setPaymentForm] = useState("2");
  const eligibleBoxes = cashBoxes.filter((box) => box.currency === currency);
  const eligibleBanks = bankAccounts.filter((bank) => bank.currency === currency);
  const needsBank = paymentForm === "2" || paymentForm === "3";
  const selectClass = "h-9 rounded-md border bg-background px-3 text-sm";

  return (
    <FormDialog
      title="Registrar pago a proveedor"
      description="Elige de dónde sale el dinero. El pago baja el saldo del banco o de la caja y deja un solo asiento; las retenciones, si las hay, van en el mismo asiento."
      action={registerSupplierPayablePaymentAction}
      submitLabel="Registrar pago"
      hiddenInputs={[{ name: "payable_id", value: payableId }, { name: "payment_id", value: paymentId }]}
      trigger={<Button size="sm" variant="outline">Registrar pago</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`supplier-document-${payableId}`}>Factura 606 asociada{linkedDocumentId ? "" : " (opcional)"}</Label>
          <select id={`supplier-document-${payableId}`} name="document_id" defaultValue={linkedDocumentId ?? "__none"} className={selectClass}>
            <option value="__none">Sin factura 606</option>
            {documents.map((document) => <option key={document.id} value={document.id}>{document.ncf}</option>)}
          </select>
          {documents.length === 0 ? <p className="text-xs text-muted-foreground">No hay facturas 606 activas de este proveedor y moneda.</p> : null}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`supplier-paid-at-${payableId}`}>Fecha de pago *</Label>
            <Input id={`supplier-paid-at-${payableId}`} name="paid_at" type="date" defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`supplier-payment-amount-${payableId}`}>Monto pagado ({currency}) *</Label>
            <Input id={`supplier-payment-amount-${payableId}`} name="amount" type="number" min="0.01" max={remaining} step="0.01" defaultValue={remaining.toFixed(2)} required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`supplier-payment-form-${payableId}`}>Forma de pago *</Label>
          <select
            id={`supplier-payment-form-${payableId}`}
            name="payment_form"
            value={paymentForm}
            onChange={(event) => setPaymentForm(event.target.value)}
            className={selectClass}
          >
            {PAYMENT_FORMS.map((form) => <option key={form.value} value={form.value}>{form.label}</option>)}
          </select>
        </div>
        {paymentForm === "2" ? (
          <div className="grid gap-2">
            <Label htmlFor={`supplier-transfer-kind-${payableId}`}>Medio *</Label>
            <select id={`supplier-transfer-kind-${payableId}`} name="transfer_kind" defaultValue="transfer" className={selectClass}>
              {BANK_TRANSFER_KINDS.map((kind) => <option key={kind.value} value={kind.value}>{kind.label}</option>)}
            </select>
          </div>
        ) : null}
        {paymentForm === "1" ? (
          <div className="grid gap-2">
            <Label htmlFor={`supplier-cash-box-${payableId}`}>Caja de efectivo *</Label>
            <select id={`supplier-cash-box-${payableId}`} name="cash_box_id" required className={selectClass}>
              <option value="">Selecciona la caja</option>
              {eligibleBoxes.map((box) => <option key={box.id} value={box.id}>{box.name} ({box.currency})</option>)}
            </select>
            {eligibleBoxes.length === 0 ? <p className="text-xs text-destructive">No hay cajas abiertas en {currency}.</p> : null}
          </div>
        ) : null}
        {needsBank ? (
          <>
            <div className="grid gap-2">
              <Label htmlFor={`supplier-bank-${payableId}`}>Cuenta bancaria *</Label>
              <select id={`supplier-bank-${payableId}`} name="bank_account_id" required className={selectClass}>
                <option value="">Selecciona la cuenta</option>
                {eligibleBanks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} ({bank.currency})</option>)}
              </select>
              {eligibleBanks.length === 0 ? <p className="text-xs text-destructive">No hay cuentas bancarias activas en {currency}.</p> : null}
            </div>
            <div className="grid gap-2">
              <Label htmlFor={`supplier-reference-${payableId}`}>{paymentForm === "3" ? "Referencia de la tarjeta" : "Nº de cheque o referencia"}</Label>
              <Input id={`supplier-reference-${payableId}`} name="reference" maxLength={80} autoComplete="off" />
            </div>
          </>
        ) : null}
        {currency === "DOP" ? (
          <input type="hidden" name="exchange_rate" value="1" />
        ) : (
          <div className="grid gap-2">
            <Label htmlFor={`supplier-payment-rate-${payableId}`}>Tasa DOP por unidad *</Label>
            <Input id={`supplier-payment-rate-${payableId}`} name="exchange_rate" type="number" min="0" step="0.000001" required />
            <p className="text-xs text-muted-foreground">El asiento y el 606 convierten el pago a pesos con esta tasa.</p>
          </div>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2"><Label htmlFor={`supplier-itbis-retained-${payableId}`}>ITBIS retenido</Label><Input id={`supplier-itbis-retained-${payableId}`} name="itbis_retained" type="number" min="0" step="0.01" defaultValue="0" /></div>
          <div className="grid gap-2">
            <Label htmlFor={`supplier-isr-type-${payableId}`}>Tipo de retención de ISR</Label>
            <select id={`supplier-isr-type-${payableId}`} name="isr_retention_type" defaultValue="" className={selectClass}>
              <option value="">Sin retención de ISR</option>
              {ISR_RETENTION_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
            </select>
          </div>
        </div>
        <div className="grid gap-2"><Label htmlFor={`supplier-isr-retained-${payableId}`}>ISR retenido</Label><Input id={`supplier-isr-retained-${payableId}`} name="isr_retained" type="number" min="0" step="0.01" defaultValue="0" /></div>
        <div className="grid gap-2"><Label htmlFor={`supplier-payment-note-${payableId}`}>Nota</Label><Input id={`supplier-payment-note-${payableId}`} name="note" maxLength={500} /></div>
        <p className="text-xs text-muted-foreground">Las retenciones se registran con los importes indicados por Contabilidad; Autiva no calcula tasas.</p>
      </div>
    </FormDialog>
  );
}

/** Pagos activos de una cuenta por pagar, con la opción de anular cada uno (con o sin factura 606). */
export function PayablePaymentsDialog({ payments, remainingLabel }: { payments: PayablePaymentRow[]; remainingLabel: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="sm" variant="ghost">Pagos ({payments.length})</Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Pagos registrados</DialogTitle>
          <DialogDescription>{remainingLabel}. Anular un pago devuelve el saldo a la cuenta por pagar, el dinero al banco o a la caja y reversa el asiento.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-md border text-sm">
          {payments.map((payment) => (
            <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <p className="font-medium">{fmtMoney(payment.amount, payment.currency)} · {fmtDate(payment.date)}</p>
                <p className="text-xs text-muted-foreground">
                  {PAYMENT_METHOD_LABELS[payment.method] ?? payment.method}
                  {payment.source ? ` · ${payment.source}` : ""}
                  {payment.reference ? ` · ${payment.reference}` : ""}
                  {payment.itbis_retained > 0 ? ` · ITBIS retenido ${fmtMoney(payment.itbis_retained, payment.currency)}` : ""}
                  {payment.isr_retained > 0 ? ` · ISR retenido ${fmtMoney(payment.isr_retained, payment.currency)}` : ""}
                </p>
              </div>
              <FormDialog
                title="Anular pago"
                description="El pago queda anulado y se conserva para auditoría."
                action={voidSupplierPaymentAction}
                submitLabel="Anular pago"
                hiddenInputs={[{ name: "payment_id", value: payment.id }]}
                trigger={<Button size="sm" variant="outline">Anular</Button>}
              >
                <div className="grid gap-2">
                  <Label htmlFor={`void-payment-${payment.id}`}>Motivo *</Label>
                  <Input id={`void-payment-${payment.id}`} name="reason" required minLength={5} maxLength={300} autoComplete="off" />
                </div>
              </FormDialog>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

interface ReceiptLineDraft {
  key: number;
  method: ReceiptMethod;
  amount: string;
  cashBoxId: string;
  bankAccountId: string;
  reference: string;
}

const RECEIPT_METHOD_OPTIONS: { value: ReceiptMethod; label: string }[] = [
  { value: "cash", label: "Efectivo" },
  { value: "transfer", label: "Transferencia" },
  { value: "card", label: "Tarjeta" },
  { value: "check", label: "Cheque" },
  { value: "other", label: "Otro" }
];

/**
 * Registra un cobro de una cuota. Un cliente puede pagar con varias formas a la vez (parte en efectivo, parte en
 * transferencia, parte en cheque): cada una es una línea con su caja o cuenta bancaria, y todas se guardan juntas como
 * un solo recibo.
 */
export function ReceiptDialog({
  receivableId,
  amortizationId,
  receiptId,
  currency,
  remaining,
  today,
  cashBoxes,
  bankAccounts
}: {
  receivableId: string;
  amortizationId?: string;
  /** Clave del recibo (idempotencia): se reintenta con la misma si el envío se corta. */
  receiptId: string;
  currency: string;
  remaining: number;
  today: string;
  cashBoxes: CashBoxOption[];
  bankAccounts: BankAccountOption[];
}) {
  const firstLine = (limit: number): ReceiptLineDraft => ({ key: 1, method: "cash", amount: limit.toFixed(2), cashBoxId: "", bankAccountId: "", reference: "" });
  const [itbisRetained, setItbisRetained] = useState("0");
  const [lines, setLines] = useState<ReceiptLineDraft[]>(() => [firstLine(remaining)]);
  const [firstAmountEdited, setFirstAmountEdited] = useState(false);
  const [nextKey, setNextKey] = useState(2);
  const eligibleBoxes = cashBoxes.filter((box) => box.currency === currency);
  const eligibleBanks = bankAccounts.filter((bank) => bank.currency === currency);
  const fieldId = amortizationId ?? receivableId;
  const cashLimit = receiptCashLimit(remaining, Number(itbisRetained));
  const received = receiptLinesTotal(lines);
  const overLimit = Math.round(received * 100) > Math.round(cashLimit * 100);
  const stillPending = Math.max(0, Math.round(remaining * 100) - Math.round(received * 100) - Math.round(Math.max(0, Number(itbisRetained) || 0) * 100)) / 100;

  const updateLine = (key: number, patch: Partial<ReceiptLineDraft>) =>
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  const reset = () => {
    setItbisRetained("0");
    setLines([firstLine(remaining)]);
    setFirstAmountEdited(false);
    setNextKey(2);
  };

  return (
    <FormDialog
      title="Registrar cobro"
      description="Aplica el cobro a la cuota pendiente. Si el cliente paga con varias formas (efectivo, transferencia, cheque…), agrégalas aquí: cada una entra a su caja o cuenta bancaria y todas se guardan juntas en un solo recibo."
      action={registerReceiptAction}
      submitLabel="Registrar cobro"
      onSuccess={reset}
      hiddenInputs={[
        { name: "receivable_id", value: receivableId },
        ...(amortizationId ? [{ name: "amortization_id", value: amortizationId }] : []),
        { name: "receipt_id", value: receiptId },
        {
          name: "lines",
          value: JSON.stringify(
            lines.map((line) => ({
              method: line.method,
              amount: Number(line.amount),
              cash_box_id: line.cashBoxId || null,
              bank_account_id: line.bankAccountId || null,
              reference: line.reference || null
            }))
          )
        }
      ]}
      trigger={<Button size="sm" variant="outline">Cobrar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`receipt-date-${fieldId}`}>Fecha del cobro *</Label>
            <Input id={`receipt-date-${fieldId}`} name="paid_at" type="date" defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`receipt-itbis-${fieldId}`}>ITBIS retenido</Label>
            <Input
              id={`receipt-itbis-${fieldId}`}
              name="itbis_retained"
              type="number"
              min="0"
              step="0.01"
              value={itbisRetained}
              onChange={(event) => {
                const retained = event.target.value;
                setItbisRetained(retained);
                // Con una sola forma de pago sin tocar, el monto sigue al disponible, como siempre.
                if (lines.length === 1) {
                  setLines((current) => current.map((line) => ({ ...line, amount: receiptAmountSuggestion(remaining, Number(retained), line.amount, firstAmountEdited) })));
                }
              }}
            />
          </div>
        </div>

        {lines.map((line, index) => {
          const destination = receiptDestination(line.method);
          const others = lines.filter((other) => other.key !== line.key);
          const lineMax = receiptLinesRemaining(cashLimit, others);
          const lineId = `${fieldId}-${line.key}`;
          return (
            <fieldset key={line.key} className="grid gap-3 rounded-md border p-3">
              <legend className="flex items-center gap-2 px-1 text-xs font-medium text-muted-foreground">
                {lines.length > 1 ? `Forma de pago ${index + 1}` : "Forma de pago"}
                {lines.length > 1 ? (
                  <button
                    type="button"
                    className="text-destructive hover:underline"
                    onClick={() => setLines((current) => current.filter((other) => other.key !== line.key))}
                  >
                    Quitar
                  </button>
                ) : null}
              </legend>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2">
                  <Label htmlFor={`receipt-method-${lineId}`}>Método</Label>
                  <select
                    id={`receipt-method-${lineId}`}
                    value={line.method}
                    onChange={(event) => updateLine(line.key, { method: event.target.value as ReceiptMethod, cashBoxId: "", bankAccountId: "" })}
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    {RECEIPT_METHOD_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor={`receipt-amount-${lineId}`}>Monto recibido ({currency}) *</Label>
                  <Input
                    id={`receipt-amount-${lineId}`}
                    type="number"
                    min="0.01"
                    max={lineMax}
                    step="0.01"
                    value={line.amount}
                    onChange={(event) => {
                      if (index === 0) setFirstAmountEdited(true);
                      updateLine(line.key, { amount: event.target.value });
                    }}
                    required
                  />
                </div>
              </div>
              {destination === "cash_box" ? (
                <div className="grid gap-2">
                  <Label htmlFor={`receipt-cash-box-${lineId}`}>Caja de efectivo *</Label>
                  <select
                    id={`receipt-cash-box-${lineId}`}
                    value={line.cashBoxId}
                    onChange={(event) => updateLine(line.key, { cashBoxId: event.target.value })}
                    required
                    className="h-9 rounded-md border bg-background px-3 text-sm"
                  >
                    <option value="">Selecciona la caja</option>
                    {eligibleBoxes.map((box) => <option key={box.id} value={box.id}>{box.name} ({box.currency})</option>)}
                  </select>
                  {eligibleBoxes.length === 0 ? <p className="text-xs text-destructive">No hay cajas abiertas en {currency}.</p> : null}
                </div>
              ) : null}
              {destination === "bank_account" ? (
                <>
                  <div className="grid gap-2">
                    <Label htmlFor={`receipt-bank-${lineId}`}>Cuenta bancaria *</Label>
                    <select
                      id={`receipt-bank-${lineId}`}
                      value={line.bankAccountId}
                      onChange={(event) => updateLine(line.key, { bankAccountId: event.target.value })}
                      required
                      className="h-9 rounded-md border bg-background px-3 text-sm"
                    >
                      <option value="">Selecciona la cuenta</option>
                      {eligibleBanks.map((bank) => <option key={bank.id} value={bank.id}>{bank.name} ({bank.currency})</option>)}
                    </select>
                    {eligibleBanks.length === 0 ? <p className="text-xs text-destructive">No hay cuentas bancarias activas en {currency}.</p> : null}
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor={`receipt-reference-${lineId}`}>{line.method === "check" ? "Nº de cheque" : "Referencia"}</Label>
                    <Input
                      id={`receipt-reference-${lineId}`}
                      value={line.reference}
                      onChange={(event) => updateLine(line.key, { reference: event.target.value })}
                      maxLength={80}
                      autoComplete="off"
                    />
                  </div>
                </>
              ) : null}
            </fieldset>
          );
        })}

        {lines.length < MAX_RECEIPT_LINES ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setLines((current) => [...current, { key: nextKey, method: "transfer", amount: newReceiptLineAmount(cashLimit, current), cashBoxId: "", bankAccountId: "", reference: "" }]);
              setNextKey((key) => key + 1);
            }}
          >
            ＋ Agregar otra forma de pago
          </Button>
        ) : null}

        <div className="grid gap-2">
          <Label htmlFor={`receipt-note-${fieldId}`}>Nota</Label>
          <Input id={`receipt-note-${fieldId}`} name="note" maxLength={500} />
        </div>
        <div className="grid gap-1 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          <p className="flex justify-between"><span>Cuota pendiente</span><span>{fmtMoney(remaining, currency)}</span></p>
          <p className="flex justify-between"><span>Recibido ahora</span><span className={overLimit ? "font-medium text-destructive" : "font-medium text-foreground"}>{fmtMoney(received, currency)}</span></p>
          <p className="flex justify-between"><span>Quedará pendiente</span><span>{fmtMoney(stillPending, currency)}</span></p>
          <p>
            Disponible para recibir: {fmtMoney(cashLimit, currency)}. Lo recibido más el ITBIS retenido no puede superar el saldo de la cuota.
            {overLimit ? " Ajusta los montos al disponible." : ""}
          </p>
        </div>
      </div>
    </FormDialog>
  );
}

/**
 * Anula un cobro de cuota: devuelve el saldo a la cuota, saca el dinero del banco o la caja y reversa el asiento.
 * Con `receiptId` anula el recibo completo (todas sus formas de pago); con `paymentId`, un cobro suelto anterior.
 */
export function VoidReceiptDialog({ receiptId, paymentId, receivableId }: { receiptId?: string | null; paymentId?: string | null; receivableId: string }) {
  const isReceipt = Boolean(receiptId);
  const key = receiptId ?? paymentId ?? "";
  return (
    <FormDialog
      title={isReceipt ? "Anular recibo" : "Anular cobro"}
      description={
        isReceipt
          ? "Se anulan todas las formas de pago del recibo: la cuota vuelve a quedar pendiente, el dinero sale de cada banco o caja donde entró y los asientos se reversan. El recibo se conserva para auditoría."
          : "La cuota vuelve a quedar pendiente, el dinero sale del banco o de la caja donde entró y el asiento se reversa. El cobro se conserva para auditoría."
      }
      action={voidReceiptAction}
      submitLabel={isReceipt ? "Anular recibo" : "Anular cobro"}
      hiddenInputs={[
        isReceipt ? { name: "receipt_id", value: key } : { name: "payment_id", value: key },
        { name: "receivable_id", value: receivableId }
      ]}
      trigger={<Button size="sm" variant="outline">Anular</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`void-receipt-${key}`}>Motivo *</Label>
        <Input id={`void-receipt-${key}`} name="reason" required minLength={5} maxLength={300} autoComplete="off" />
      </div>
    </FormDialog>
  );
}

export function CashBoxQuickActions({
  cashBoxId,
  name,
  currency,
  expected,
  isOpen,
  isActive
}: {
  cashBoxId: string;
  name: string;
  currency: string;
  expected: number;
  isOpen: boolean;
  isActive: boolean;
}) {
  if (!isActive) return <span className="text-xs text-muted-foreground">Inactiva</span>;
  return isOpen ? (
    <CloseCashBoxDialog cashBoxId={cashBoxId} name={name} currency={currency} expected={expected} trigger={<Button size="sm" variant="outline">Cerrar</Button>} />
  ) : (
    <OpenCashBoxButton cashBoxId={cashBoxId} name={name} />
  );
}

export function OpenCashBoxButton({ cashBoxId, name }: { cashBoxId: string; name: string }) {
  const open = useToastAction(openCashBoxAction);
  return (
    <ConfirmDialog
      title={`Abrir ${name}`}
      description="La caja queda disponible para registrar ingresos y egresos."
      confirmLabel="Abrir caja"
      action={open.submit}
      hiddenInputs={[{ name: "cash_box_id", value: cashBoxId }]}
      trigger={<Button size="sm" variant="outline" disabled={open.pending}>Abrir</Button>}
    />
  );
}

export function CloseCashBoxDialog({
  cashBoxId,
  name,
  currency,
  expected,
  trigger
}: {
  cashBoxId: string;
  name: string;
  currency: string;
  expected: number;
  trigger?: React.ReactNode;
}) {
  return (
    <FormDialog
      title={`Cerrar ${name}`}
      description={`Saldo esperado por el sistema: ${expected.toLocaleString("es-DO", { minimumFractionDigits: 2 })} ${currency}.`}
      action={closeCashBoxAction}
      submitLabel="Cerrar caja"
      hiddenInputs={[{ name: "cash_box_id", value: cashBoxId }]}
      trigger={trigger ?? <Button size="sm" variant="outline">Cerrar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`close-counted-${cashBoxId}`}>Efectivo contado ({currency}) *</Label>
          <Input id={`close-counted-${cashBoxId}`} name="counted_balance" type="number" min={0} step="0.01" defaultValue={expected.toFixed(2)} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`close-notes-${cashBoxId}`}>Notas del arqueo</Label>
          <Input id={`close-notes-${cashBoxId}`} name="notes" maxLength={500} placeholder="Explica cualquier diferencia" />
        </div>
        <p className="text-xs text-muted-foreground">El saldo de la caja queda en el efectivo contado y se guarda el arqueo con la diferencia.</p>
      </div>
    </FormDialog>
  );
}

export function EditCashBoxDialog({
  cashBoxId,
  name,
  branchId,
  branches,
  accountingAccounts,
  accountingAccountId,
  adjustmentAccountId
}: {
  cashBoxId: string;
  name: string;
  branchId: string | null;
  branches: BranchOption[];
  accountingAccounts: AccountingAccountOption[];
  accountingAccountId: string | null;
  adjustmentAccountId: string | null;
}) {
  return (
    <FormDialog
      title="Editar caja"
      action={updateCashBoxAction}
      submitLabel="Guardar cambios"
      hiddenInputs={[{ name: "cash_box_id", value: cashBoxId }]}
      trigger={<Button size="sm" variant="outline">Editar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`edit-box-name-${cashBoxId}`}>Nombre *</Label>
          <Input id={`edit-box-name-${cashBoxId}`} name="name" defaultValue={name} required />
        </div>
        <div className="grid gap-2">
          <Label>Sucursal</Label>
          <Select name="branch_id" defaultValue={branchId ?? "__none"}>
            <SelectTrigger><SelectValue placeholder="Ninguna" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__none">Sin sucursal</SelectItem>
              {branches.length ? branches.map((branch) => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>) : <SelectEmpty>No hay sucursales configuradas.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>
        <AccountingAccountSelect
          name="accounting_account_id"
          label="Cuenta contable de caja"
          accounts={accountingAccounts}
          selectedId={accountingAccountId}
        />
        <AccountingAccountSelect
          name="adjustment_account_id"
          label="Cuenta de ajuste de arqueo"
          accounts={accountingAccounts}
          selectedId={adjustmentAccountId}
          hint="Para sobrantes/faltantes de arqueo."
        />
      </div>
    </FormDialog>
  );
}

export function AccountingAccountSelect({
  name,
  label,
  accounts,
  selectedId,
  hint
}: {
  name: string;
  label: string;
  accounts: AccountingAccountOption[];
  selectedId?: string | null;
  hint?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      <Select name={name} defaultValue={selectedId ?? "__none"}>
        <SelectTrigger><SelectValue placeholder="Sin cuenta contable" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__none">Sin cuenta contable</SelectItem>
          {accounts.map((account) => (
            <SelectItem key={account.id} value={account.id}>{account.code} · {account.name}</SelectItem>
          ))}
          {!accounts.length ? <SelectEmpty>No hay cuentas activas imputables.</SelectEmpty> : null}
        </SelectContent>
      </Select>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function ToggleCashBoxActiveButton({ cashBoxId, isActive }: { cashBoxId: string; isActive: boolean }) {
  const toggle = useToastAction(toggleCashBoxActiveAction);
  return (
    <ConfirmDialog
      title={isActive ? "Desactivar caja" : "Activar caja"}
      description={isActive ? "La caja conserva su historial y deja de aceptar movimientos." : "La caja vuelve a estar disponible para abrirse."}
      confirmLabel={isActive ? "Desactivar" : "Activar"}
      destructive={isActive}
      action={toggle.submit}
      hiddenInputs={[{ name: "cash_box_id", value: cashBoxId }, { name: "is_active", value: String(!isActive) }]}
      trigger={<Button size="sm" variant="outline" disabled={toggle.pending}>{isActive ? "Desactivar" : "Activar"}</Button>}
    />
  );
}

export function VoidTransactionButton({ transactionId }: { transactionId: string }) {
  return (
    <FormDialog
      title="Anular movimiento"
      description="El saldo de la cuenta o caja se revierte. La anulación queda en la auditoría."
      action={voidTransactionAction}
      submitLabel="Anular movimiento"
      hiddenInputs={[{ name: "transaction_id", value: transactionId }]}
      trigger={<Button size="sm" variant="outline">Anular</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`void-reason-${transactionId}`}>Motivo *</Label>
        <Input id={`void-reason-${transactionId}`} name="reason" minLength={5} maxLength={500} required />
      </div>
    </FormDialog>
  );
}

export function VoidTransferButton({ transferGroupId }: { transferGroupId: string }) {
  return (
    <FormDialog
      title="Anular transferencia"
      description="Se anulan juntas las dos patas y se revierte su asiento contable."
      action={voidTransferAction}
      submitLabel="Anular transferencia"
      hiddenInputs={[{ name: "transfer_group_id", value: transferGroupId }]}
      trigger={<Button size="sm" variant="outline">Anular transferencia</Button>}
    >
      <div className="grid gap-2">
        <Label htmlFor={`void-transfer-reason-${transferGroupId}`}>Motivo *</Label>
        <Input id={`void-transfer-reason-${transferGroupId}`} name="reason" minLength={5} maxLength={500} required />
      </div>
    </FormDialog>
  );
}

export function PostTransactionButton({ transactionId, accounts }: { transactionId: string; accounts: AccountingAccountOption[] }) {
  return (
    <FormDialog
      title="Contabilizar movimiento"
      description="Selecciona la cuenta contable de contrapartida para generar el asiento."
      action={postTransactionAction}
      submitLabel="Contabilizar"
      hiddenInputs={[{ name: "transaction_id", value: transactionId }]}
      trigger={<Button size="sm" variant="outline">Contabilizar</Button>}
    >
      <AccountingAccountSelect name="counterparty_account_id" label="Contrapartida contable" accounts={accounts} />
    </FormDialog>
  );
}

export function TransferDialog({ options, today }: { options: TransferOption[]; today: string }) {
  const [from, setFrom] = useState("");
  const transferCurrency = options.find((option) => option.value === from)?.currency;
  return (
    <FormDialog
      title="Transferencia interna"
      description="Mueve fondos entre bancos y cajas de la misma moneda en una sola operación."
      action={transferFundsAction}
      submitLabel="Transferir"
      trigger={<Button variant="outline"><ArrowRightLeft /> Transferir</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label>Origen *</Label>
            <Select name="from" required value={from} onValueChange={setFrom}>
            <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
            <SelectContent>
              {options.length ? options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>) : <SelectEmpty>No hay cuentas ni cajas disponibles.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>
        {transferCurrency === "USD" ? (
          <div className="grid gap-2">
            <Label htmlFor="transfer-exchange-rate">Tasa DOP por USD *</Label>
            <Input id="transfer-exchange-rate" name="exchange_rate" type="number" min="0.000001" step="0.000001" required />
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label>Destino *</Label>
          <Select name="to" required>
            <SelectTrigger><SelectValue placeholder="Selecciona" /></SelectTrigger>
            <SelectContent>
              {options.length ? options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>) : <SelectEmpty>No hay cuentas ni cajas disponibles.</SelectEmpty>}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor="transfer-amount">Monto *</Label>
            <Input id="transfer-amount" name="amount" type="number" min={0.01} step="0.01" required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="transfer-date">Fecha *</Label>
            <Input id="transfer-date" name="date" type="date" defaultValue={today} required />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="transfer-note">Nota</Label>
          <Input id="transfer-note" name="note" maxLength={500} />
        </div>
      </div>
    </FormDialog>
  );
}

export function CommissionPayButton({ commissionId }: { commissionId: string }) {
  const pay = useToastAction(payCommissionAction);
  return (
    <ConfirmDialog
      title="Marcar comisión como pagada"
      description="Registra la liquidación de la comisión al vendedor. Queda en la auditoría y no se puede deshacer."
      confirmLabel="Marcar pagada"
      action={pay.submit}
      hiddenInputs={[{ name: "commission_id", value: commissionId }]}
      trigger={<Button type="button" size="sm" variant="outline" disabled={pay.pending}>Pagar</Button>}
    />
  );
}
