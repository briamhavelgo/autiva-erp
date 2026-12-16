"use client";

import { useState } from "react";
import { Button, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { decideSuspicionAction, recordProsecutorNoticeAction, reopenSuspicionAction } from "./actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface CaseActionsProps {
  caseId: string;
  status: "open" | "reported" | "dismissed";
  reportedOn: string | null;
  reference: string | null;
  analysis: string | null;
  today: string;
  /** Caso del listado de la ONU (art. 40): hay que notificar al Ministerio Público además del ROS. */
  unListed?: boolean;
  prosecutorNotifiedOn?: string | null;
  prosecutorReference?: string | null;
}

function DecisionFields({ status, reportedOn, reference, analysis, today, unListed, prosecutorNotifiedOn }: Omit<CaseActionsProps, "caseId">) {
  const [decision, setDecision] = useState<"reported" | "dismissed">(status === "dismissed" ? "dismissed" : "reported");
  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        <Label htmlFor="ros-decision">Decisión del oficial</Label>
        <select
          id="ros-decision"
          name="decision"
          value={decision}
          onChange={(event) => setDecision(event.target.value === "dismissed" ? "dismissed" : "reported")}
          className={selectClass}
          disabled={status === "reported"}
        >
          <option value="reported">Se remitió el ROS a la UAF</option>
          <option value="dismissed">No se reporta</option>
        </select>
        {status === "reported" ? <input type="hidden" name="decision" value="reported" /> : null}
      </div>
      {decision === "reported" && unListed && !prosecutorNotifiedOn ? (
        <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
          Antes de dar el ROS por enviado, registra la notificación al Ministerio Público: la Norma la exige con un cliente del listado de la ONU (art. 40).
        </p>
      ) : null}
      {decision === "reported" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="ros-reported-on">Fecha de envío a la UAF</Label>
            <Input id="ros-reported-on" name="reported_on" type="date" max={today} defaultValue={reportedOn ?? today} required />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="ros-reference">Número de acuse (opcional)</Label>
            <Input id="ros-reference" name="reference" defaultValue={reference ?? ""} maxLength={120} />
          </div>
        </div>
      ) : null}
      <div className="grid gap-2">
        <Label htmlFor="ros-analysis">Análisis que sustenta la decisión</Label>
        <Textarea id="ros-analysis" name="analysis" rows={4} maxLength={2000} defaultValue={analysis ?? ""} required />
        <p className="text-xs text-muted-foreground">Queda como constancia y se conserva 10 años (Norma 02-2018, art. 33).</p>
      </div>
    </div>
  );
}

export function CaseActions(props: CaseActionsProps) {
  const reopen = useToastAction(reopenSuspicionAction);
  const { caseId, status, reportedOn, reference, analysis, today, unListed, prosecutorNotifiedOn, prosecutorReference } = props;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {unListed && status !== "dismissed" ? (
        <FormDialog
          trigger={<Button size="sm" variant={prosecutorNotifiedOn ? "outline" : "destructive"}>{prosecutorNotifiedOn ? "Editar la notificación" : "Registrar notificación al Ministerio Público"}</Button>}
          title="Notificación al Ministerio Público"
          description="El sistema no notifica nada: lo haces tú y aquí dejas la constancia (Norma 02-2018, art. 40)."
          action={recordProsecutorNoticeAction}
          hiddenInputs={[{ name: "case_id", value: caseId }]}
          submitLabel="Guardar constancia"
          contentClassName="sm:max-w-md"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="mp-notified-on">Fecha de la notificación</Label>
              <Input id="mp-notified-on" name="notified_on" type="date" max={today} defaultValue={prosecutorNotifiedOn ?? today} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="mp-reference">Referencia o número (opcional)</Label>
              <Input id="mp-reference" name="reference" defaultValue={prosecutorReference ?? ""} maxLength={120} />
            </div>
          </div>
        </FormDialog>
      ) : null}
      <FormDialog
        trigger={<Button size="sm" variant={status === "open" ? "default" : "outline"}>{status === "open" ? "Decidir" : "Editar"}</Button>}
        title={status === "open" ? "Decidir sobre la operación" : "Corregir la decisión"}
        description="El sistema no envía nada a la UAF: el reporte lo haces tú y aquí dejas la constancia (Norma 02-2018, art. 36)."
        action={decideSuspicionAction}
        hiddenInputs={[{ name: "case_id", value: caseId }]}
        submitLabel="Guardar decisión"
        contentClassName="sm:max-w-lg"
      >
        <DecisionFields status={status} reportedOn={reportedOn} reference={reference} analysis={analysis} today={today} unListed={unListed} prosecutorNotifiedOn={prosecutorNotifiedOn} />
      </FormDialog>
      {status === "dismissed" ? (
        <form action={reopen.submit}>
          <input type="hidden" name="case_id" value={caseId} />
          <Button type="submit" size="sm" variant="ghost" disabled={reopen.pending}>{reopen.pending ? "Reabriendo…" : "Reabrir"}</Button>
        </form>
      ) : null}
    </div>
  );
}
