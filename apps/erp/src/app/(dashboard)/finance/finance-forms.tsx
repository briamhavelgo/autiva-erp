"use client";

import { Button, HelpTooltip, Input, Label } from "@autiva/ui/components";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormDialog } from "@/components/form-dialog";
import { payCommissionAction, registerSupplierPayablePaymentAction, registerReceiptAction } from "./actions";
import { useToastAction } from "@/lib/use-toast-action";

export interface SupplierTaxDocumentOption {
  id: string;
  ncf: string;
  currency: string;
  exchange_rate: number;
}

export function RecordPayablePayment({
  payableId,
  paymentId,
  currency,
  remaining,
  today,
  documents
}: {
  payableId: string;
  paymentId: string;
  currency: string;
  remaining: number;
  today: string;
  documents: SupplierTaxDocumentOption[];
}) {
  return (
    <FormDialog
      title="Registrar pago a proveedor"
      description="Guarda el pago y actualiza la cuenta por pagar. No crea un movimiento bancario o de caja."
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
          <select id={`supplier-payment-form-${payableId}`} name="payment_form" defaultValue="2" className="h-9 rounded-md border bg-background px-3 text-sm">
            <option value="1">01 · Efectivo</option><option value="2">02 · Cheque/transferencia/depósito</option>
            <option value="3">03 · Tarjeta</option><option value="4">04 · Compra a crédito</option>
            <option value="5">05 · Permuta</option><option value="6">06 · Nota de crédito</option><option value="7">07 · Mixto</option>
          </select>
        </div>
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

export function ReceiptForm({ receivableId, remaining, paymentId }: { receivableId: string; remaining: number; paymentId: string }) {
  const { submit, pending } = useToastAction(registerReceiptAction);
  return (
    <form action={submit} className="flex items-center gap-1">
      <input type="hidden" name="receivable_id" value={receivableId} />
      <input type="hidden" name="payment_id" value={paymentId} />
       <div className="flex items-center gap-1">
         <HelpTooltip text={`Monto que se está cobrando. No puede superar el saldo pendiente de ${remaining.toLocaleString("es-DO")} en la moneda de la cuenta.`} />
         <Input name="amount" type="number" min={1} max={remaining} step="0.01" className="h-8 w-24" aria-label="Monto recibido" />
         <Input name="itbis_retained" type="number" min={0} step="0.01" defaultValue={0} className="h-8 w-20" aria-label="ITBIS retenido por el cliente" title="ITBIS que el cliente retuvo de esta factura (si aplica)" />
       </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Cobrar</Button>
    </form>
  );
}

export function ReceiptDialog({
  receivableId,
  amortizationId,
  paymentId,
  currency,
  remaining,
  today
}: {
  receivableId: string;
  amortizationId: string;
  paymentId: string;
  currency: string;
  remaining: number;
  today: string;
}) {
  return (
    <FormDialog
      title="Registrar cobro"
      description="Aplica el cobro a esta cuota y lo guarda en el historial de pagos. No crea un movimiento bancario."
      action={registerReceiptAction}
      submitLabel="Registrar cobro"
      hiddenInputs={[
        { name: "receivable_id", value: receivableId },
        { name: "amortization_id", value: amortizationId },
        { name: "payment_id", value: paymentId }
      ]}
      trigger={<Button size="sm" variant="outline">Cobrar</Button>}
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`receipt-amount-${amortizationId}`}>Monto recibido ({currency}) *</Label>
            <Input id={`receipt-amount-${amortizationId}`} name="amount" type="number" min="0.01" max={remaining} step="0.01" defaultValue={remaining.toFixed(2)} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`receipt-itbis-${amortizationId}`}>ITBIS retenido</Label>
            <Input id={`receipt-itbis-${amortizationId}`} name="itbis_retained" type="number" min="0" step="0.01" defaultValue="0" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`receipt-date-${amortizationId}`}>Fecha del cobro *</Label>
            <Input id={`receipt-date-${amortizationId}`} name="paid_at" type="date" defaultValue={today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`receipt-method-${amortizationId}`}>Método</Label>
            <select id={`receipt-method-${amortizationId}`} name="method" defaultValue="cash" className="h-9 rounded-md border bg-background px-3 text-sm">
              <option value="cash">Efectivo</option>
              <option value="transfer">Transferencia</option>
              <option value="card">Tarjeta</option>
              <option value="check">Cheque</option>
              <option value="other">Otro</option>
            </select>
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`receipt-note-${amortizationId}`}>Nota</Label>
          <Input id={`receipt-note-${amortizationId}`} name="note" maxLength={500} />
        </div>
        <p className="text-xs text-muted-foreground">El monto recibido más el ITBIS retenido no puede superar el saldo de la cuota.</p>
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
