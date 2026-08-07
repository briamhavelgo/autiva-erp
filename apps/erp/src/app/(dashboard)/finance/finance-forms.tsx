"use client";

import { Input, Button } from "@autiva/ui/components";
import { settlePayableAction, registerReceiptAction } from "./actions";

export function SettlePayable({ payableId }: { payableId: string }) {
  return (
    <form action={settlePayableAction}>
      <input type="hidden" name="payable_id" value={payableId} />
      <Button type="submit" size="sm" variant="outline">Pagar</Button>
    </form>
  );
}

export function ReceiptForm({ receivableId, remaining }: { receivableId: string; remaining: number }) {
  return (
    <form action={registerReceiptAction} className="flex items-center gap-2">
      <input type="hidden" name="receivable_id" value={receivableId} />
      <Input name="amount" type="number" min={1} max={remaining} step="0.01" className="h-8 w-28" />
      <Button type="submit" size="sm" variant="outline">Cobrar</Button>
    </form>
  );
}
