"use client";

import { useActionState } from "react";
import { Button } from "@autiva/ui/components";
import { verifyCustomerDocumentsAction, type ActionResult } from "../actions";

export function VerifyDocumentsForm({ customerId }: { customerId: string }) {
  const [state, action, pending] = useActionState(verifyCustomerDocumentsAction, {} as ActionResult);

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="customer_id" value={customerId} />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Verificando…" : "Verificar ahora"}
      </Button>
      {state.error ? <p className="text-xs text-destructive">{state.error}</p> : null}
      {state.success ? <p className="text-xs text-muted-foreground">{state.success}</p> : null}
    </form>
  );
}
