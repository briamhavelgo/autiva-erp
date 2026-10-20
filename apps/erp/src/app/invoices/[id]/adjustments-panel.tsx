"use client";

import { Badge, Button } from "@autiva/ui/components";
import { RefreshCw, Send } from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { fmtDateTime, type BadgeVariant } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { refreshEcfAdjustmentAction, transmitEcfAdjustmentAction } from "./actions";
import { CreateAdjustmentDialog } from "./create-adjustment-dialog";

export type AdjustmentView = {
  id: string;
  ecf_type: string;
  modification_code: string;
  reason: string;
  status: string;
  amount: number;
  itbis: number;
  total: number;
  currency: string;
  encf: string | null;
  error: string | null;
  applied_at: string | null;
  created_at: string;
};

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  pending: "Pendiente de transmitir",
  signed: "Nota firmada",
  not_sent: "No enviada",
  sent: "Enviada a la DGII",
  unknown: "Resultado incierto",
  accepted: "Aceptada por la DGII",
  accepted_conditional: "Aceptada condicional",
  rejected: "Rechazada por la DGII",
  error: "Error de transmisión",
  cancelled: "Cancelada"
};

const STATUS_VARIANTS: Record<string, BadgeVariant> = {
  draft: "secondary",
  pending: "warning",
  signed: "info",
  not_sent: "warning",
  sent: "info",
  unknown: "warning",
  accepted: "success",
  accepted_conditional: "success",
  rejected: "destructive",
  error: "destructive",
  cancelled: "secondary"
};

const CODE_LABELS: Record<string, string> = {
  "1": "Devolución total",
  "2": "Corrección de texto",
  "3": "Modificación de monto"
};

function fmtMoney(value: number, currency: string): string {
  return new Intl.NumberFormat("es-DO", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "DOP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

export function AdjustmentsPanel({
  invoiceId,
  adjustments,
  canCreate
}: {
  invoiceId: string;
  adjustments: AdjustmentView[];
  canCreate: boolean;
}) {
  const transmit = useToastAction(transmitEcfAdjustmentAction);
  const refresh = useToastAction(refreshEcfAdjustmentAction);

  return (
    <div className="mb-4 rounded-lg border bg-card p-4 print:hidden">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Notas de crédito/débito e-CF (E33/E34)</h3>
        {canCreate ? <CreateAdjustmentDialog invoiceId={invoiceId} /> : null}
      </div>
      {adjustments.length === 0 ? (
        <p className="text-sm text-muted-foreground">Esta factura todavía no tiene notas e-CF.</p>
      ) : (
        <ul className="divide-y">
          {adjustments.map((adjustment) => {
            const canTransmit = ["pending", "signed", "not_sent", "error"].includes(adjustment.status);
            const canRefresh = ["sent", "unknown"].includes(adjustment.status) ||
              (["accepted", "accepted_conditional"].includes(adjustment.status) && !adjustment.applied_at);
            return (
              <li key={adjustment.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <Badge variant="info">{adjustment.ecf_type}</Badge>
                <StatusBadge value={adjustment.status} labels={STATUS_LABELS} variants={STATUS_VARIANTS} />
                <span className="font-mono text-xs">{adjustment.encf ?? "sin e-NCF"}</span>
                <span className="text-xs text-muted-foreground">{CODE_LABELS[adjustment.modification_code] ?? adjustment.modification_code}</span>
                <span className="ml-auto font-medium">{fmtMoney(adjustment.total, adjustment.currency)}</span>
                {adjustment.applied_at ? (
                  <span className="text-xs text-muted-foreground">Contabilizada {fmtDateTime(adjustment.applied_at)}</span>
                ) : null}
                {canTransmit ? (
                  <form action={transmit.submit}>
                    <input type="hidden" name="adjustment_id" value={adjustment.id} />
                    <Button type="submit" size="sm" variant="outline" disabled={transmit.pending}>
                      <Send /> {transmit.pending ? "Transmitiendo..." : adjustment.status === "pending" ? "Transmitir" : "Reintentar"}
                    </Button>
                  </form>
                ) : null}
                {canRefresh ? (
                  <form action={refresh.submit}>
                    <input type="hidden" name="adjustment_id" value={adjustment.id} />
                    <Button type="submit" size="sm" variant="outline" disabled={refresh.pending}>
                      <RefreshCw /> {refresh.pending ? "Consultando..." : "Ver estado"}
                    </Button>
                  </form>
                ) : null}
                {adjustment.error ? (
                  <span className="w-full truncate text-xs text-destructive" title={adjustment.error}>{adjustment.error}</span>
                ) : null}
                {adjustment.status === "unknown" ? (
                  <span className="w-full text-xs text-warning">Consulta DGII/OFV por e-NCF antes de reintentar.</span>
                ) : null}
                <span className="w-full text-xs text-muted-foreground">{adjustment.reason}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
