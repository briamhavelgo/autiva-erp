"use client";

import { useState } from "react";
import { Button } from "@autiva/ui/components";
import { Copy, Check, RotateCw, Trash2 } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { resendInvitationAction, revokeInvitationAction } from "./actions";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { toast } from "sonner";

interface InvitationRowActionsProps {
  invitationId: string;
  email: string;
  token: string;
  landingUrl: string;
  canManage: boolean;
}

export function InvitationRowActions({
  invitationId,
  email,
  token,
  landingUrl,
  canManage
}: InvitationRowActionsProps) {
  const [copied, setCopied] = useState(false);
  const resendState = useToastAction(resendInvitationAction);
  const revokeState = useToastAction(revokeInvitationAction);

  const inviteLink = `${landingUrl}/accept-invite?token=${token}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink);
      setCopied(true);
      toast.success("Enlace de invitación copiado al portapapeles");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("No se pudo copiar el enlace");
    }
  };

  if (!canManage) {
    return null;
  }

  return (
    <div className="flex items-center gap-1.5 justify-end">
      {/* Botón copiar enlace */}
      <Button
        variant="ghost"
        size="sm"
        onClick={handleCopy}
        className="h-8 gap-1 text-xs text-muted-foreground hover:text-foreground"
        title="Copiar enlace directo de invitación"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-500" />
            <span className="text-emerald-500 font-medium">Copiado</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" />
            <span>Copiar link</span>
          </>
        )}
      </Button>

      {/* Diálogo para Reenviar / Renovar */}
      <ConfirmDialog
        title="Reenviar invitación"
        description={`Se generará un nuevo enlace de invitación para ${email} y se extenderá el plazo de validez por 7 días más.`}
        confirmLabel="Reenviar y Renovar"
        action={resendState.submit}
        hiddenInputs={[{ name: "invitation_id", value: invitationId }]}
        trigger={
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            disabled={resendState.pending}
          >
            <RotateCw className={`h-3.5 w-3.5 ${resendState.pending ? "animate-spin" : ""}`} />
            <span>Reenviar</span>
          </Button>
        }
      />

      {/* Diálogo para Revocar */}
      <ConfirmDialog
        title="Revocar invitación"
        description={`¿Estás seguro de que deseas cancelar la invitación para ${email}? El enlace actual quedará invalidado de inmediato.`}
        confirmLabel="Revocar invitación"
        destructive
        action={revokeState.submit}
        hiddenInputs={[{ name: "invitation_id", value: invitationId }]}
        trigger={
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            title="Revocar invitación"
            disabled={revokeState.pending}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        }
      />
    </div>
  );
}
