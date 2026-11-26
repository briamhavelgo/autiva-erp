"use client";

import { useState } from "react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { SALE_DOCUMENT_LABELS, SALE_DOCUMENT_LITERAL_LISTS, type SaleDocumentModality } from "@/lib/sale-document-requirements";
import { useToastAction } from "@/lib/use-toast-action";
import { activateSaleDocumentPolicyAction, createSaleDocumentPolicyDraftAction } from "./actions";

type Policy = {
  id: string;
  modality: string;
  version: number;
  status: string;
};

type Requirement = {
  policy_id: string;
  stage: string;
  document_code: string;
};

const MODALITIES = Object.keys(SALE_DOCUMENT_LITERAL_LISTS) as SaleDocumentModality[];
const STAGES = [
  { value: "before_confirm", label: "Antes de confirmar" },
  { value: "before_invoice", label: "Antes de facturar" },
  { value: "before_delivery", label: "Antes de entregar" }
] as const;

function modalityLabel(value: string): string {
  return value in SALE_DOCUMENT_LITERAL_LISTS
    ? SALE_DOCUMENT_LITERAL_LISTS[value as SaleDocumentModality].label
    : value;
}

function statusLabel(value: string): string {
  return ({ draft: "Borrador", verified: "Verificada", active: "Activa", retired: "Retirada" } as Record<string, string>)[value] ?? value;
}

function CreatePolicyForm() {
  const { state, submit, pending } = useToastAction(createSaleDocumentPolicyDraftAction);
  const [modality, setModality] = useState<SaleDocumentModality>("financing");
  return (
    <form action={submit} className="space-y-4 rounded-md border p-4">
      <div>
        <h3 className="font-medium">Crear borrador</h3>
        <p className="text-sm text-muted-foreground">
          Selecciona requisitos de la lista literal disponible para la modalidad y asígnalos a una etapa. El borrador no afecta ventas.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sale-document-modality">Modalidad</Label>
        <select
          id="sale-document-modality"
          name="modality"
          value={modality}
          onChange={(event) => setModality(event.target.value as SaleDocumentModality)}
          className="h-10 rounded-md border bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {MODALITIES.map((modality) => (
            <option key={modality} value={modality}>{modalityLabel(modality)}</option>
          ))}
        </select>
      </div>
      <p className="text-xs text-muted-foreground">
        Para guardar, configura al menos un requisito en cada etapa. La lista no agrega documentos nuevos ni asigna etapas automáticamente.
      </p>
      {STAGES.map(({ value: stage, label }) => (
        <fieldset key={stage} className="space-y-2 rounded-md bg-muted/30 p-3">
          <legend className="px-1 text-sm font-medium">{label}</legend>
          <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
            {SALE_DOCUMENT_LITERAL_LISTS[modality].codes.map((code) => (
                <label key={`${stage}-${code}`} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="requirement"
                    value={`${stage}:${code}`}
                    className="mt-0.5 accent-primary"
                  />
                  <span>{SALE_DOCUMENT_LABELS[code] ?? code}</span>
                </label>
            ))}
          </div>
        </fieldset>
      ))}
      {state.error ? <p role="alert" className="text-sm text-destructive">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success">{state.success}</p> : null}
      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar borrador"}</Button>
    </form>
  );
}

function PolicyActivationForm({ policy }: { policy: Policy }) {
  const { state, submit, pending } = useToastAction(activateSaleDocumentPolicyAction);
  return (
    <form action={submit} className="mt-3 grid gap-3 rounded-md border p-3 sm:grid-cols-2">
      <input type="hidden" name="policy_id" value={policy.id} />
      <div className="grid gap-1.5">
        <Label htmlFor={`policy-function-${policy.id}`}>Función de gerencia</Label>
        <Input id={`policy-function-${policy.id}`} name="approver_function" maxLength={120} required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`policy-evidence-${policy.id}`}>Referencia de aprobación</Label>
        <Input id={`policy-evidence-${policy.id}`} name="evidence_reference" maxLength={500} required />
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        Al activar un borrador se registra esta aprobación y se usa la activación de política existente.
      </p>
      {state.error ? <p role="alert" className="text-sm text-destructive sm:col-span-2">{state.error}</p> : null}
      {state.success ? <p role="status" className="text-sm text-success sm:col-span-2">{state.success}</p> : null}
      <Button type="submit" disabled={pending} className="sm:col-span-2">
        {pending ? "Activando…" : policy.status === "verified" ? "Activar política" : "Aprobar y activar"}
      </Button>
    </form>
  );
}

export function SaleDocumentPolicyManager({ policies, requirements }: { policies: Policy[]; requirements: Requirement[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Políticas documentales de venta</CardTitle>
        <CardDescription>
          Gestiona borradores por modalidad. Solo se pueden seleccionar documentos de las listas literales existentes; activar una política cambia los requisitos de avance.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <CreatePolicyForm />
        {policies.length ? (
          <ul className="divide-y rounded-md border">
            {policies.map((policy) => (
              <li key={policy.id} className="space-y-2 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{modalityLabel(policy.modality)} · v{policy.version}</span>
                  <span className="text-sm text-muted-foreground">{statusLabel(policy.status)}</span>
                </div>
                <ul className="space-y-1 text-sm">
                  {STAGES.map(({ value: stage, label }) => {
                    const codes = requirements
                      .filter((requirement) => requirement.policy_id === policy.id && requirement.stage === stage)
                      .map(({ document_code }) => SALE_DOCUMENT_LABELS[document_code] ?? document_code);
                    return (
                      <li key={stage}>
                        <span className="font-medium">{label}:</span>{" "}
                        {codes.length ? codes.join(", ") : <span className="text-muted-foreground">Sin requisitos</span>}
                      </li>
                    );
                  })}
                </ul>
                {policy.status === "draft" || policy.status === "verified" ? <PolicyActivationForm policy={policy} /> : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-md border p-3 text-sm text-muted-foreground">Aún no hay políticas documentales configuradas para este concesionario.</p>
        )}
      </CardContent>
    </Card>
  );
}
