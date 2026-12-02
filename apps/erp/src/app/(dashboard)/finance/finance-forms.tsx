"use client";

import { useState } from "react";
import { ArrowRightLeft } from "lucide-react";
import { Button, Input, Label, Select, SelectContent, SelectEmpty, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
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
  voidTransactionAction,
  voidTransferAction
} from "./actions";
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

export function RecordPayablePayment({
  payableId,
  paymentId,
  currency,
  remaining,
  today,
  documents,
  cashBoxes
}: {
  payableId: string;
  paymentId: string;
  currency: string;
  remaining: number;
  today: string;
  documents: SupplierTaxDocumentOption[];
  cashBoxes: CashBoxOption[];
}) {
  const [paymentForm, setPaymentForm] = useState("2");
  const eligibleBoxes = cashBoxes.filter((box) => box.currency === currency);

  return (
    <FormDialog
      title="Registrar pago a proveedor"
      description="Guarda el pago y actualiza la cuenta por pagar. Si es en efectivo, descuenta la caja seleccionada."
      action={registerSupplierPayablePaymentAction}
      submitLabel="Registrar pago"
      hiddenInputs={[{ name: "payable_id", value: payableId }, { name: "payment_id", value: paymentId }]}
      trigger={<Button size="sm" variant="outline">Registrar pago</Button>}
    >
      <div className="grid gap-3">
        <div className="grid gap-2">
          <Label htmlFor={`supplier-document-${payableId}`}>Factura 606 asociada (opcional)</Label>
          <select id={`supplier-document-${payableId}`} name="document_id" defaultValue="__none" className="h-9 rounded-md border bg-background px-3 text-sm">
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
            className="h-9 rounded-md border bg-background px-3 text-sm"
          >
            <option value="1">01 · Efectivo</option><option value="2">02 · Cheque/transferencia/depósito</option>
            <option value="3">03 · Tarjeta</option><option value="4">04 · Compra a crédito</option>
            <option value="5">05 · Permuta</option><option value="6">06 · Nota de crédito</option><option value="7">07 · Mixto</option>
          </select>
        </div>
        {paymentForm === "1" ? (
          <div className="grid gap-2">
            <Label htmlFor={`supplier-cash-box-${payableId}`}>Caja de efectivo *</Label>
            <select id={`supplier-cash-box-${payableId}`} name="cash_box_id" required className="h-9 rounded-md border bg-background px-3 text-sm">
              <option value="">Selecciona la caja</option>
              {eligibleBoxes.map((box) => <option key={box.id} value={box.id}>{box.name} ({box.currency})</option>)}
            </select>
            {eligibleBoxes.length === 0 ? <p className="text-xs text-destructive">No hay cajas abiertas en {currency}.</p> : null}
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor={`supplier-payment-rate-${payableId}`}>Tasa DOP por unidad para el 606</Label>
          <Input id={`supplier-payment-rate-${payableId}`} name="exchange_rate" type="number" min="0" step="0.000001" defaultValue={currency === "DOP" ? "1" : ""} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2"><Label htmlFor={`supplier-itbis-retained-${payableId}`}>ITBIS retenido</Label><Input id={`supplier-itbis-retained-${payableId}`} name="itbis_retained" type="number" min="0" step="0.01" defaultValue="0" /></div>
          <div className="grid gap-2"><Label htmlFor={`supplier-isr-type-${payableId}`}>Tipo retención ISR</Label><Input id={`supplier-isr-type-${payableId}`} name="isr_retention_type" type="number" min="1" max="9" step="1" /></div>
        </div>
        <div className="grid gap-2"><Label htmlFor={`supplier-isr-retained-${payableId}`}>ISR retenido</Label><Input id={`supplier-isr-retained-${payableId}`} name="isr_retained" type="number" min="0" step="0.01" defaultValue="0" /></div>
        <div className="grid gap-2"><Label htmlFor={`supplier-payment-note-${payableId}`}>Nota</Label><Input id={`supplier-payment-note-${payableId}`} name="note" maxLength={500} /></div>
        <p className="text-xs text-muted-foreground">Las retenciones se registran con los importes indicados por Contabilidad; Autiva no calcula tasas.</p>
      </div>
    </FormDialog>
  );
}

export function ReceiptDialog({
  receivableId,
  amortizationId,
  paymentId,
  currency,
  remaining,
  today,
  cashBoxes
}: {
  receivableId: string;
  amortizationId?: string;
  paymentId: string;
  currency: string;
  remaining: number;
  today: string;
  cashBoxes: CashBoxOption[];
}) {
  const [method, setMethod] = useState("cash");
  const eligibleBoxes = cashBoxes.filter((box) => box.currency === currency);
  const fieldId = amortizationId ?? receivableId;

  return (
    <FormDialog
      title="Registrar cobro"
      description="Aplica el cobro a la cuota pendiente. Si es en efectivo, entra a la caja seleccionada."
      action={registerReceiptAction}
      submitLabel="Registrar cobro"
      hiddenInputs={[
        { name: "receivable_id", value: receivableId },
        ...(amortizationId ? [{ name: "amortization_id", value: amortizationId }] : []),
        { name: "payment_id", value: paymentId }
      ]}
      trigger={<Button size="sm" variant="outline">Cobrar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`receipt-amount-${fieldId}`}>Monto recibido ({currency}) *</Label>
            <Input id={`receipt-amount-${fieldId}`} name="amount" type="number" min="0.01" max={remaining} step="0.01" defaultValue={remaining.toFixed(2)} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`receipt-itbis-${fieldId}`}>ITBIS retenido</Label>
            <Input id={`receipt-itbis-${fieldId}`} name="itbis_retained" type="number" min="0" step="0.01" defaultValue="0" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`receipt-date-${fieldId}`}>Fecha del cobro *</Label>
            <Input id={`receipt-date-${fieldId}`} name="paid_at" type="date" defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`receipt-method-${fieldId}`}>Método</Label>
            <select
              id={`receipt-method-${fieldId}`}
              name="method"
              value={method}
              onChange={(event) => setMethod(event.target.value)}
              className="h-9 rounded-md border bg-background px-3 text-sm"
            >
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia</option>
              <option value="card">Tarjeta</option>
              <option value="check">Cheque</option>
              <option value="other">Otro</option>
            </select>
          </div>
        </div>
        {method === "cash" ? (
          <div className="grid gap-2">
            <Label htmlFor={`receipt-cash-box-${fieldId}`}>Caja de efectivo *</Label>
            <select id={`receipt-cash-box-${fieldId}`} name="cash_box_id" required className="h-9 rounded-md border bg-background px-3 text-sm">
              <option value="">Selecciona la caja</option>
              {eligibleBoxes.map((box) => <option key={box.id} value={box.id}>{box.name} ({box.currency})</option>)}
            </select>
            {eligibleBoxes.length === 0 ? <p className="text-xs text-destructive">No hay cajas abiertas en {currency}.</p> : null}
          </div>
        ) : null}
        <div className="grid gap-2">
          <Label htmlFor={`receipt-note-${fieldId}`}>Nota</Label>
          <Input id={`receipt-note-${fieldId}`} name="note" maxLength={500} />
        </div>
        <p className="text-xs text-muted-foreground">El monto recibido más el ITBIS retenido no puede superar el saldo de la cuota.</p>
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
