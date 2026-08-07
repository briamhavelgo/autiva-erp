"use client";

import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button } from "@eltanque/ui/components";
import {
  cancelSaleOrderAction, confirmSaleOrderAction, deliverSaleOrderAction, emitInvoiceAction, type ActionResult
} from "../actions";

const initial: ActionResult = {};

export function OrderActions({ orderId, status }: { orderId: string; status: string }) {
  const confirm = useActionState(confirmSaleOrderAction, initial);
  const cancel = useActionState(cancelSaleOrderAction, initial);
  const invoice = useActionState(emitInvoiceAction, initial);
  const deliver = useActionState(deliverSaleOrderAction, initial);

  useEffect(() => {
    if (invoice[0].success) toast.success(invoice[0].success);
    if (invoice[0].error) toast.error(invoice[0].error);
  }, [invoice[0]]);
  useEffect(() => {
    if (confirm[0].success) toast.success(confirm[0].success);
    if (confirm[0].error) toast.error(confirm[0].error);
  }, [confirm[0]]);
  useEffect(() => {
    if (deliver[0].success) toast.success(deliver[0].success);
    if (deliver[0].error) toast.error(deliver[0].error);
  }, [deliver[0]]);
  useEffect(() => {
    if (cancel[0].success) toast.success(cancel[0].success);
    if (cancel[0].error) toast.error(cancel[0].error);
  }, [cancel[0]]);

  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" ? (
        <form action={confirm[1]}>
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" disabled={confirm[2]}>Confirmar orden</Button>
        </form>
      ) : null}

      {status === "confirmed" ? (
        <form action={invoice[1]}>
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" variant="brand" disabled={invoice[2]}>Emitir factura NCF (B01)</Button>
        </form>
      ) : null}

      {status === "invoiced" ? (
        <form action={deliver[1]}>
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" disabled={deliver[2]}>Registrar entrega</Button>
        </form>
      ) : null}

      {status === "draft" || status === "confirmed" ? (
        <form action={cancel[1]}>
          <input type="hidden" name="order_id" value={orderId} />
          <Button type="submit" variant="outline" disabled={cancel[2]}>Cancelar</Button>
        </form>
      ) : null}
    </div>
  );
}
