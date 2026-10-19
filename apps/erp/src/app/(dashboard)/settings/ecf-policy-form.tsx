"use client";

import { useState } from "react";
import { Badge, Button, Card, CardContent, Checkbox, Input, Label, Textarea } from "@autiva/ui/components";
import { FormDialog } from "@/components/form-dialog";
import { useToastAction } from "@/lib/use-toast-action";
import { createEcfContingencyAction, revokeEcfContingencyAction, updateEcfPolicyAction } from "./actions";

const ECF_TYPES = ["E31", "E32", "E33", "E34"] as const;

type EcfSequenceRow = {
  readonly ecf_type: string;
  readonly range_start: number;
  readonly range_end: number;
  readonly current: number;
  readonly expires_at: string | null;
  readonly enabled: boolean;
};

type ContingencyRow = {
  readonly id: string;
  readonly reference: string;
  readonly reason: string;
  readonly valid_from: string;
  readonly valid_until: string;
  readonly document_path: string;
  readonly revoked_at: string | null;
};

export function EcfPolicyForm({
  mandatoryAt,
  sequences,
  contingencies,
  today
}: {
  readonly mandatoryAt: string | null;
  readonly sequences: readonly EcfSequenceRow[];
  readonly contingencies: readonly ContingencyRow[];
  readonly today: string;
}) {
  const policy = useToastAction(updateEcfPolicyAction);
  const createContingency = useToastAction(createEcfContingencyAction);
  const [documentName, setDocumentName] = useState("");

  return (
    <div className="space-y-6">
      <form action={policy.submit} className="space-y-4">
        <Card>
          <CardContent className="space-y-6 pt-6">
            <div className="space-y-1 border-b pb-3">
              <h3 className="text-base font-semibold">Rangos autorizados y entrada en obligatoriedad</h3>
              <p className="text-sm text-muted-foreground">
                Registra los rangos de e-NCF aprobados por la DGII y su vencimiento. El contador actual no se puede retroceder.
              </p>
            </div>

            <div className="grid gap-2 md:max-w-sm">
              <Label htmlFor="ecf-mandatory-at">Fecha desde la que e-CF es obligatorio</Label>
              <Input id="ecf-mandatory-at" name="ecf_mandatory_at" type="date" defaultValue={mandatoryAt ?? ""} />
              <p className="text-xs text-muted-foreground">Desde esta fecha se bloquean nuevas facturas B si no existe una contingencia DGII documentada y vigente.</p>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {ECF_TYPES.map((ecfType) => {
                const sequence = sequences.find((item) => item.ecf_type === ecfType);
                const current = Number(sequence?.current ?? 0);
                return (
                  <section key={ecfType} className="space-y-4 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold">{ecfType}</h4>
                      <Badge variant={sequence?.enabled ? "success" : "secondary"}>
                        {sequence?.enabled ? "Habilitado" : "Deshabilitado"}
                      </Badge>
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="grid gap-2">
                        <Label htmlFor={`${ecfType}-range-start`}>Inicio del rango autorizado</Label>
                        <Input id={`${ecfType}-range-start`} name={`${ecfType}_range_start`} type="number" min="1" max="9999999999" step="1" defaultValue={sequence?.range_start ?? ""} inputMode="numeric" />
                      </div>
                      <div className="grid gap-2">
                        <Label htmlFor={`${ecfType}-range-end`}>Final del rango autorizado</Label>
                        <Input id={`${ecfType}-range-end`} name={`${ecfType}_range_end`} type="number" min="1" max="9999999999" step="1" defaultValue={sequence?.range_end ?? ""} inputMode="numeric" />
                      </div>
                      <div className="grid gap-2 sm:col-span-2">
                        <Label htmlFor={`${ecfType}-expires-at`}>Vencimiento de la autorización</Label>
                        <Input id={`${ecfType}-expires-at`} name={`${ecfType}_expires_at`} type="date" defaultValue={sequence?.expires_at ?? ""} />
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {current === 0 ? "Aún no se ha asignado un e-NCF de este rango." : `Último asignado: ${ecfType}${String(current).padStart(10, "0")}`}
                    </p>
                    <div className="flex items-start gap-2">
                      <Checkbox key={`${ecfType}-${String(sequence?.enabled ?? false)}`} id={`${ecfType}-enabled`} name={`${ecfType}_enabled`} defaultChecked={sequence?.enabled ?? false} />
                      <Label htmlFor={`${ecfType}-enabled`} className="text-sm font-normal">Permitir emitir comprobantes de este tipo</Label>
                    </div>
                  </section>
                );
              })}
            </div>
          </CardContent>
        </Card>
        <Button type="submit" disabled={policy.pending}>
          {policy.pending ? "Guardando rangos…" : "Guardar política e-CF"}
        </Button>
      </form>

      <Card>
        <CardContent className="space-y-5 pt-6">
          <div className="space-y-1 border-b pb-3">
            <h3 className="text-base font-semibold">Contingencias autorizadas por DGII</h3>
            <p className="text-sm text-muted-foreground">Cada excepción debe incluir la referencia oficial, el período y el PDF de soporte. Solo sirve mientras esté vigente y no haya sido revocada.</p>
          </div>

          <form action={createContingency.submit} className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="ecf-contingency-reference">Referencia de autorización DGII/OFV</Label>
              <Input id="ecf-contingency-reference" name="reference" required maxLength={120} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="ecf-contingency-from">Válida desde</Label>
                <Input id="ecf-contingency-from" name="valid_from" type="date" required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="ecf-contingency-until">Válida hasta</Label>
                <Input id="ecf-contingency-until" name="valid_until" type="date" required />
              </div>
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="ecf-contingency-reason">Motivo de la contingencia</Label>
              <Textarea id="ecf-contingency-reason" name="reason" required minLength={5} maxLength={1000} rows={3} />
            </div>
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="ecf-contingency-document">Autorización DGII en PDF (máximo 10 MB)</Label>
              <Input
                id="ecf-contingency-document"
                name="authorization_document"
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(event) => setDocumentName(event.target.files?.[0]?.name ?? "")}
              />
              {documentName ? <span className="text-xs text-muted-foreground">{documentName}</span> : null}
            </div>
            <div className="md:col-span-2">
              <Button type="submit" variant="outline" disabled={createContingency.pending}>
                {createContingency.pending ? "Registrando soporte…" : "Registrar contingencia"}
              </Button>
            </div>
          </form>

          {contingencies.length > 0 ? (
            <ul className="divide-y rounded-lg border">
              {contingencies.map((authorization) => {
                const expired = authorization.valid_until < today;
                const revoked = Boolean(authorization.revoked_at);
                return (
                  <li key={authorization.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{authorization.reference}</span>
                        <Badge variant={revoked ? "secondary" : expired ? "warning" : "success"}>
                          {revoked ? "Revocada" : expired ? "Vencida" : "Vigente"}
                        </Badge>
                        <Badge variant="info">PDF archivado</Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{authorization.reason}</p>
                      <p className="text-xs text-muted-foreground">Vigencia: {authorization.valid_from} a {authorization.valid_until}</p>
                    </div>
                    {!revoked ? (
                      <FormDialog
                        title="Revocar autorización de contingencia"
                        description={`La referencia ${authorization.reference} dejará de permitir la emisión de facturas B desde su fecha de revocación.`}
                        action={revokeEcfContingencyAction}
                        submitLabel="Revocar autorización"
                        hiddenInputs={[{ name: "authorization_id", value: authorization.id }]}
                        trigger={<Button type="button" size="sm" variant="destructive">Revocar</Button>}
                      >
                        <p className="text-sm text-muted-foreground">Esta acción queda registrada y no se puede deshacer.</p>
                      </FormDialog>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No hay contingencias registradas.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
