"use client";

import { Badge, Button } from "@autiva/ui/components";
import { RefreshCw, Send } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { refreshEcfStatusAction, retryEcfTransmissionAction } from "./actions";

const STATUS_LABELS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "info" }> = {
  pending: { label: "Transmisión pendiente", variant: "warning" },
  sent: { label: "Enviada a la DGII", variant: "info" },
  accepted: { label: "Aceptada por la DGII", variant: "success" },
  accepted_conditional: { label: "Aceptada condicional", variant: "success" },
  rejected: { label: "Rechazada por la DGII", variant: "destructive" },
  error: { label: "Error de transmisión", variant: "destructive" }
};

export type EcfTransmissionView = {
  id: string;
  encf: string;
  track_id: string | null;
  status: string;
  error: string | null;
} | null;

export function EcfActions({ invoiceId, transmission }: { invoiceId: string; transmission: EcfTransmissionView }) {
  const retry = useToastAction(retryEcfTransmissionAction);
  const refresh = useToastAction(refreshEcfStatusAction);
  if (!transmission) return null;

  const status = STATUS_LABELS[transmission.status] ?? { label: transmission.status, variant: "secondary" as const };
  const canRetry = !transmission.track_id || transmission.status === "error" || transmission.status === "pending";
  const canRefresh = Boolean(transmission.track_id) && transmission.status === "sent";

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Badge variant={status.variant}>{status.label}</Badge>
      {transmission.error ? <span className="max-w-md truncate text-xs text-destructive" title={transmission.error}>{transmission.error}</span> : null}
      {canRetry ? (
        <form action={retry.submit}>
          <input type="hidden" name="invoice_id" value={invoiceId} />
          <Button type="submit" size="sm" variant="outline" disabled={retry.pending}>
            <Send /> {retry.pending ? "Transmitiendo..." : "Reintentar transmisión"}
          </Button>
        </form>
      ) : null}
      {canRefresh ? (
        <form action={refresh.submit}>
          <input type="hidden" name="invoice_id" value={invoiceId} />
          <Button type="submit" size="sm" variant="outline" disabled={refresh.pending}>
            <RefreshCw /> {refresh.pending ? "Consultando..." : "Consultar estado"}
          </Button>
        </form>
      ) : null}
    </div>
  );
}
