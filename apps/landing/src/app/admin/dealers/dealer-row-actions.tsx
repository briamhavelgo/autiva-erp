"use client";

import Link from "next/link";
import { useActionState, useEffect } from "react";
import { toast } from "sonner";
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { resendDealerInviteAction, updateDealerAction, type AdminActionResult } from "./actions";

const initial: AdminActionResult = {};
const LANDING_URL = process.env.NEXT_PUBLIC_LANDING_URL ?? "http://localhost:3000";

export function DealerRowActions({
  dealer,
  invite
}: {
  dealer: { id: string; name: string; plan: string; status: string };
  invite?: { id: string; email: string; token: string } | null;
}) {
  const [state, action, pending] = useActionState(updateDealerAction, initial);
  const [resendState, resendAction, resendPending] = useActionState(resendDealerInviteAction, initial);

  useEffect(() => {
    if (state.success) toast.success(state.success);
    if (state.error) toast.error(state.error);
  }, [state]);

  useEffect(() => {
    if (resendState.success) toast.success(resendState.success);
    if (resendState.error) toast.error(resendState.error);
  }, [resendState]);

  async function copyInvite() {
    if (!invite) return;
    await navigator.clipboard.writeText(`${LANDING_URL}/accept-invite?token=${invite.token}`);
    toast.success("Enlace de invitación copiado");
  }

  return (
    <div className="flex flex-col items-end gap-2">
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

        <Button asChild size="sm" variant="outline">
          <Link href={`/admin/dealers/${dealer.id}`}>Ver</Link>
        </Button>
      </div>

      {invite ? (
        <div className="flex items-center justify-end gap-2 text-xs text-muted-foreground">
          <span>Invitación pendiente: {invite.email}</span>
          <Button type="button" size="sm" variant="ghost" onClick={copyInvite}>
            Copiar enlace
          </Button>
          <form action={resendAction}>
            <input type="hidden" name="invitation_id" value={invite.id} />
            <Button type="submit" size="sm" variant="ghost" disabled={resendPending}>
              {resendPending ? "…" : "Reenviar"}
            </Button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
