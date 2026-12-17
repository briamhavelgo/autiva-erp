"use client";

import { Button, HelpTooltip, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  cancelSaleOrderAction, confirmSaleOrderAction, emitInvoiceAction
} from "../actions";

export interface OrderActionPendingStages {
  before_confirm?: string[];
  before_invoice?: string[];
}

function confirmHelpText(pending: string[]): string {
  if (pending.length > 0) {
    return `Para confirmar, completa y aprueba en el Expediente de la venta (Checklist documental): ${pending.join(", ")}. Genera el PDF, adjunta la copia firmada y pulsa «Aceptar firma / copia»; si no puedes obtenerlo, un dueño, administrador o gerente puede autorizar una excepción con motivo.`;
  }
  return "Los documentos de la etapa Confirmar están aprobados o tienen excepción vigente. Al confirmar, la orden pasa a Confirmada y se habilita la emisión de la factura NCF.";
}

function invoiceHelpText(pending: string[], ncfType: string): string {
  if (pending.length > 0) {
    return `Para emitir la factura (${ncfType}), completa y aprueba en el Expediente de la venta (Checklist documental): ${pending.join(", ")}. Si un documento muestra «Faltan datos ERP», completa esos datos en el ERP antes de emitir su PDF; si no puedes obtenerlo, un dueño, administrador o gerente puede autorizar una excepción con motivo.`;
  }
  return `Los documentos de la etapa Facturar están aprobados o tienen excepción vigente. Al emitir la factura (${ncfType}) se asigna el NCF y la orden pasa a Facturada; si el sistema señala un documento o evidencia faltante, adjúntalo y acéptalo en el Expediente.`;
}

export function OrderActions({
  orderId,
  status,
  ncfType,
  hasTradeIn = false,
  pendingStages = {}
}: {
  orderId: string;
  status: string;
  ncfType?: string | null;
  hasTradeIn?: boolean;
  pendingStages?: OrderActionPendingStages;
}) {
  const confirm = useToastAction(confirmSaleOrderAction);
  const cancel = useToastAction(cancelSaleOrderAction);
  const invoice = useToastAction(emitInvoiceAction);
  const ncfLabel = ncfType ?? "B01";

  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <form action={confirm.submit} className="flex items-center gap-1.5">
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" disabled={confirm.pending}>Confirmar orden</Button>
          <HelpTooltip text={confirmHelpText(pendingStages.before_confirm ?? [])} />
        </form>
      ) : null}

      {status === "confirmed" ? (
        hasTradeIn ? (
          <p className="self-center text-xs text-muted-foreground">Emisión bloqueada: el valor de la permuta aún no se aplica a la venta.</p>
        ) : (
          <form action={invoice.submit} className="flex items-center gap-1.5">
            <input type="hidden" name="order_id" value={orderId} />
            <Button type="submit" variant="brand" disabled={invoice.pending}>Emitir factura NCF ({ncfLabel})</Button>
            <HelpTooltip text={invoiceHelpText(pendingStages.before_invoice ?? [], ncfLabel)} />
          </form>
        )
      ) : null}

      {status === "invoiced" ? (
        <p className="self-center text-xs text-muted-foreground">Registra la entrega en el panel «Entrega del vehículo»; la autoriza el administrador.</p>
      ) : null}

      {status === "draft" || status === "confirmed" ? (
        hasTradeIn ? (
          <p className="self-center text-xs text-muted-foreground">Cancelación bloqueada: hay una permuta registrada.</p>
        ) : (
          <form action={cancel.submit}>
            <input type="hidden" name="order_id" value={orderId} />
            <div className="grid gap-2">
              <Label htmlFor={`cancel-reason-${orderId}`}>Motivo de cancelación *</Label>
              <Input id={`cancel-reason-${orderId}`} name="reason" maxLength={1000} required />
            </div>
            <Button type="submit" variant="outline" disabled={cancel.pending}>Cancelar</Button>
          </form>
        )
      ) : null}
    </div>
  );
}
