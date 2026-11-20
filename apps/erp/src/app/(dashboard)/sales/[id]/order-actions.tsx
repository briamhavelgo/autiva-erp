"use client";

import { Button, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  cancelSaleOrderAction, confirmSaleOrderAction, emitInvoiceAction
} from "../actions";

export function OrderActions({ orderId, status, ncfType, hasTradeIn = false }: { orderId: string; status: string; ncfType?: string | null; hasTradeIn?: boolean }) {
  const confirm = useToastAction(confirmSaleOrderAction);
  const cancel = useToastAction(cancelSaleOrderAction);
  const invoice = useToastAction(emitInvoiceAction);

  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <form action={confirm.submit}>
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" disabled={confirm.pending}>Confirmar orden</Button>
        </form>
      ) : null}

      {status === "confirmed" ? (
        hasTradeIn ? (
          <p className="self-center text-xs text-muted-foreground">Emisión bloqueada: el valor de la permuta aún no se aplica a la venta.</p>
        ) : (
          <form action={invoice.submit}>
            <input type="hidden" name="order_id" value={orderId} />
            <Button type="submit" variant="brand" disabled={invoice.pending}>Emitir factura NCF ({ncfType ?? "B01"})</Button>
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
