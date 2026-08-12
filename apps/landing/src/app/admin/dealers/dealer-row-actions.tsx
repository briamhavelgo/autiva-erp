"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { reloadIaCreditsAction, updateDealerAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};

export function DealerRowActions({ dealer }: { dealer: { id: string; name: string; plan: string; status: string } }) {
  const [state, action, pending] = useActionState(updateDealerAction, initial);
  const [iaState, iaAction, iaPending] = useActionState(reloadIaCreditsAction, initial);

  useEffect(() => {
    if (state.success) toast.success(state.success);
    if (state.error) toast.error(state.error);
  }, [state]);

  useEffect(() => {
    if (iaState.success) toast.success(iaState.success);
    if (iaState.error) toast.error(iaState.error);
  }, [iaState]);

  return (
    <div className="flex items-center justify-end gap-2">
      <form action={action} className="flex items-center gap-2">
        <input type="hidden" name="dealer_id" value={dealer.id} />
        <Select name="plan" defaultValue={dealer.plan}>
          <SelectTrigger className="h-8 w-28 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="starter">Starter</SelectItem>
            <SelectItem value="pro">Pro</SelectItem>
          </SelectContent>
        </Select>
        <Select name="status" defaultValue={dealer.status}>
          <SelectTrigger className="h-8 w-28 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="trial">Prueba</SelectItem>
            <SelectItem value="active">Activo</SelectItem>
            <SelectItem value="suspended">Suspendido</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit" size="sm" variant="ghost" disabled={pending}>
          {pending ? "…" : "Guardar"}
        </Button>
      </form>

      {dealer.plan === "pro" ? (
        <form action={iaAction}>
          <input type="hidden" name="dealer_id" value={dealer.id} />
          <input type="hidden" name="amount" value="500" />
          <Button type="submit" size="sm" variant="outline" className="text-xs" disabled={iaPending}>
            {iaPending ? "…" : "+500 IA"}
          </Button>
        </form>
      ) : null}

      <Button asChild size="sm" variant="outline">
        <Link href={`/admin/dealers/${dealer.id}`}>Ver</Link>
      </Button>
    </div>
  );
}
