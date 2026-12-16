"use client";

import { useState } from "react";
import { Button, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { decideSuspicionAction, reopenSuspicionAction } from "./actions";

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface CaseActionsProps {
  caseId: string;
  status: "open" | "reported" | "dismissed";
  reportedOn: string | null;
  reference: string | null;
  analysis: string | null;
  today: string;
}

function DecisionFields({ status, reportedOn, reference, analysis, today }: Omit<CaseActionsProps, "caseId">) {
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
  const { caseId, status, reportedOn, reference, analysis, today } = props;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <FormDialog
        trigger={<Button size="sm" variant={status === "open" ? "default" : "outline"}>{status === "open" ? "Decidir" : "Editar"}</Button>}
        title={status === "open" ? "Decidir sobre la operación" : "Corregir la decisión"}
        description="El sistema no envía nada a la UAF: el reporte lo haces tú y aquí dejas la constancia (Norma 02-2018, art. 36)."
        action={decideSuspicionAction}
        hiddenInputs={[{ name: "case_id", value: caseId }]}
        submitLabel="Guardar decisión"
        contentClassName="sm:max-w-lg"
      >
        <DecisionFields status={status} reportedOn={reportedOn} reference={reference} analysis={analysis} today={today} />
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
