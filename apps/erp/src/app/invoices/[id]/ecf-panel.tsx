"use client";

import { Badge, Button } from "@autiva/ui/components";
import { RefreshCw, Send } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { refreshEcfStatusAction, retryEcfTransmissionAction } from "./actions";

const STATUS_LABELS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "info" }> = {
  pending: { label: "Transmisión pendiente", variant: "warning" },
  signed: { label: "e-CF firmado", variant: "info" },
  not_sent: { label: "e-CF no enviado", variant: "warning" },
  sent: { label: "Enviada a la DGII", variant: "info" },
  accepted: { label: "Aceptada por la DGII", variant: "success" },
  accepted_conditional: { label: "Aceptada condicional", variant: "success" },
  rejected: { label: "Rechazada por la DGII", variant: "destructive" },
  unknown: { label: "Resultado incierto", variant: "warning" },
  annulment_pending: { label: "Solicitud ANECF en curso", variant: "warning" },
  annulment_unknown: { label: "Estado ANECF incierto", variant: "warning" },
  annulled: { label: "e-NCF anulado por ANECF", variant: "secondary" },
  error: { label: "Error de transmisión", variant: "destructive" }
};

const RFCE_STATUS_LABELS: Record<string, { label: string; variant: "success" | "warning" | "destructive" | "secondary" | "info" }> = {
  signed: { label: "Resumen firmado; pendiente de envío", variant: "warning" },
  not_sent: { label: "RFCE no enviado", variant: "warning" },
  sent: { label: "RFCE enviado; respuesta pendiente", variant: "info" },
  accepted: { label: "RFCE aceptado inmediatamente", variant: "success" },
  accepted_conditional: { label: "RFCE aceptado condicionalmente", variant: "success" },
  rejected: { label: "RFCE rechazado", variant: "destructive" },
  annulment_pending: { label: "RFCE pendiente de ANECF", variant: "warning" },
  annulment_unknown: { label: "Estado RFCE incierto por ANECF", variant: "warning" },
  annulled: { label: "RFCE anulado por ANECF", variant: "secondary" },
  unknown: { label: "Resultado RFCE incierto", variant: "warning" },
  error: { label: "Error al guardar el RFCE", variant: "destructive" }
};

export type EcfTransmissionView = {
  id: string;
  encf: string;
  track_id: string | null;
  status: string;
  error: string | null;
  has_signed_xml: boolean;
} | null;

export type RfceTransmissionView = {
  encf: string;
  status: string;
  last_error: string | null;
} | null;

export function EcfActions({
  invoiceId,
  transmission,
  rfceTransmission
}: {
  invoiceId: string;
  transmission: EcfTransmissionView;
  rfceTransmission: RfceTransmissionView;
}) {
  const retry = useToastAction(retryEcfTransmissionAction);
  const refresh = useToastAction(refreshEcfStatusAction);
  if (!transmission) return null;

  const status = STATUS_LABELS[transmission.status] ?? { label: transmission.status, variant: "secondary" as const };
  const rfceStatus = rfceTransmission
    ? RFCE_STATUS_LABELS[rfceTransmission.status] ?? { label: rfceTransmission.status, variant: "secondary" as const }
    : null;
  const canRetryRfce = Boolean(rfceTransmission && ["signed", "not_sent"].includes(rfceTransmission.status));
  const canRetryEcf = !rfceTransmission && !transmission.track_id && (
    transmission.status === "pending" ||
    transmission.status === "signed" ||
    transmission.status === "not_sent" ||
    (transmission.status === "error" && !transmission.has_signed_xml)
  );
  const canRefresh = Boolean(transmission.track_id) && ["sent", "unknown"].includes(transmission.status);
  const canRetry = canRetryRfce || canRetryEcf;

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Badge variant={status.variant}>{status.label}</Badge>
      {rfceTransmission && rfceStatus ? (
        <span className="inline-flex items-center gap-2">
          <span className="text-xs text-muted-foreground">RFCE · {rfceTransmission.encf}</span>
          <Badge variant={rfceStatus.variant}>{rfceStatus.label}</Badge>
        </span>
      ) : null}
      {rfceTransmission ? <span className="text-xs text-muted-foreground">El e-CF firmado se conserva; este resultado corresponde al resumen RFCE.</span> : null}
      {transmission.error ? <span className="max-w-md truncate text-xs text-destructive" title={transmission.error}>{transmission.error}</span> : null}
      {rfceTransmission?.last_error ? <span className="max-w-md truncate text-xs text-destructive" title={rfceTransmission.last_error}>{rfceTransmission.last_error}</span> : null}
      {transmission.status === "unknown" || rfceTransmission?.status === "unknown" || (transmission.status === "error" && transmission.has_signed_xml && !transmission.track_id) ? (
        <span className="w-full text-xs text-warning">Consulta DGII/OFV por e-NCF antes de reintentar.</span>
      ) : null}
      {canRetry ? (
        <form action={retry.submit}>
          <input type="hidden" name="invoice_id" value={invoiceId} />
          <Button type="submit" size="sm" variant="outline" disabled={retry.pending}>
            <Send /> {retry.pending ? "Transmitiendo..." : canRetryRfce ? "Enviar o reintentar RFCE" : "Transmitir e-CF"}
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
