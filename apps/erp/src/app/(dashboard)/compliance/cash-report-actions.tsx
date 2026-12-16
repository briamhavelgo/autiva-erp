"use client";

import { useState } from "react";
import { Button, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { reopenCashReportAction, saveCashReportAction } from "./actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface CashReportActionsProps {
  orderId: string;
  orderNo: string;
  /** Qué se hizo ya con el reporte: `null` si sigue pendiente. */
  status: "sent" | "not_required" | null;
  reportedOn: string | null;
  reference: string | null;
  note: string | null;
  today: string;
}

function CashReportFields({ status: initial, reportedOn, reference, note, today }: Omit<CashReportActionsProps, "orderId" | "orderNo">) {
  const [status, setStatus] = useState<"sent" | "not_required">(initial ?? "sent");
  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="cash-report-status">¿Qué pasó con el reporte?</Label>
        <select
          id="cash-report-status"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value === "not_required" ? "not_required" : "sent")}
          className={selectClass}
        >
          <option value="sent">Ya lo envié a la UAF</option>
          <option value="not_required">No corresponde reportarla</option>
        </select>
      </div>
      {status === "sent" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="cash-report-date">Fecha de envío</Label>
            <Input id="cash-report-date" name="reported_on" type="date" max={today} defaultValue={reportedOn ?? today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="cash-report-reference">Número de acuse (opcional)</Label>
            <Input id="cash-report-reference" name="reference" defaultValue={reference ?? ""} maxLength={120} />
          </div>
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="cash-report-note">{status === "sent" ? "Nota (opcional)" : "Motivo"}</Label>
        <Textarea id="cash-report-note" name="note" rows={3} maxLength={500} defaultValue={note ?? ""} required={status === "not_required"} />
        {status === "not_required" ? (
          <p className="text-xs text-muted-foreground">Queda guardado como constancia de que el oficial revisó la operación y por qué no se reporta.</p>
        ) : (
          <p className="text-xs text-muted-foreground">El acuse que te entrega la UAF se adjunta en el expediente del cliente (tipo «Acuse del reporte de efectivo»).</p>
        )}
      </div>
    </div>
  );
}

export function CashReportActions(props: CashReportActionsProps) {
  const reopen = useToastAction(reopenCashReportAction);
  const { orderId, orderNo, status, reportedOn, reference, note, today } = props;
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <FormDialog
        trigger={<Button size="sm" variant={status ? "outline" : "default"}>{status ? "Editar" : "Registrar"}</Button>}
        title={`Reporte de efectivo: orden ${orderNo}`}
        description="El sistema no envía nada a la UAF. Aquí queda la constancia de lo que hiciste (Norma 02-2018, art. 34)."
        action={saveCashReportAction}
        hiddenInputs={[{ name: "sale_order_id", value: orderId }]}
        submitLabel="Guardar registro"
        contentClassName="sm:max-w-lg"
      >
        <CashReportFields status={status} reportedOn={reportedOn} reference={reference} note={note} today={today} />
      </FormDialog>
      {status === "not_required" ? (
        <form action={reopen.submit}>
          <input type="hidden" name="sale_order_id" value={orderId} />
          <Button type="submit" size="sm" variant="ghost" disabled={reopen.pending}>{reopen.pending ? "Reabriendo…" : "Reabrir"}</Button>
        </form>
      ) : null}
    </div>
  );
}
