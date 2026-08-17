"use client";

import { Button, HelpTooltip, Input } from "@autiva/ui/components";
import { settlePayableAction, registerReceiptAction } from "./actions";
import { useToastAction } from "@/lib/use-toast-action";

export function SettlePayable({ payableId }: { payableId: string }) {
  const { submit, pending } = useToastAction(settlePayableAction);
  return (
    <form action={submit}>
      <input type="hidden" name="payable_id" value={payableId} />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Pagar</Button>
    </form>
  );
}

export function ReceiptForm({ receivableId, remaining }: { receivableId: string; remaining: number }) {
  const { submit, pending } = useToastAction(registerReceiptAction);
  return (
    <form action={submit} className="flex items-center gap-2">
      <input type="hidden" name="receivable_id" value={receivableId} />
       <div className="flex items-center gap-1">
         <HelpTooltip text={`Monto que se está cobrando. No puede superar el saldo pendiente de ${remaining.toLocaleString("es-DO")} en la moneda de la cuenta.`} />
         <Input name="amount" type="number" min={1} max={remaining} step="0.01" className="h-8 w-28" />
       </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>Cobrar</Button>
    </form>
  );
}
