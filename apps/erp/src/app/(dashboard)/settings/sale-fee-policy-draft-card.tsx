"use client";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import type { Json } from "@autiva/database";
import { buildSaleFeePolicyDraftRules, type SaleFeeOriginClass } from "@/lib/sale-fee-policy-draft";
import { VEHICLE_SOURCE_LABELS } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { activateSaleFeePolicyAction, createSaleFeePolicyDraftAction } from "./actions";

type Draft = {
  id: string;
  version: number;
  status: string;
  rules: Json;
  proposed_valid_from: string | null;
  proposed_valid_until: string | null;
  created_at: string;
  activated_at: string | null;
};

type Source = { source: string; sellable: boolean };

const ORIGIN_CLASS_LABELS: Record<SaleFeeOriginClass, string> = {
  imported: "Importado",
  local: "Local",
  dealer_purchase: "Compra a dealer",
  excluded: "Excluido del cálculo"
};

function policyRules(value: Json): Record<string, Json> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, Json>
    : {};
}

function activatedAtLabel(value: string): string {
  return new Intl.DateTimeFormat("es-DO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Santo_Domingo"
  }).format(new Date(value));
}

function DraftActivationForm({ draft, today }: { draft: Draft; today: string }) {
  const { submit, pending } = useToastAction(activateSaleFeePolicyAction);
  return (
    <details className="mt-3 rounded-md border p-3">
      <summary className="cursor-pointer text-sm font-medium">Registrar evidencia y activar versión {draft.version}</summary>
      <form action={submit} className="mt-3 grid gap-3 sm:grid-cols-2">
        <input type="hidden" name="version_id" value={draft.id} />
        <div className="grid gap-1.5">
          <Label htmlFor={`sale-fee-approver-${draft.id}`}>Nombre declarado del profesional</Label>
          <Input id={`sale-fee-approver-${draft.id}`} name="approver_name" maxLength={160} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`sale-fee-function-${draft.id}`}>Función declarada</Label>
          <Input id={`sale-fee-function-${draft.id}`} name="approver_function" maxLength={120} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`sale-fee-approval-date-${draft.id}`}>Fecha de aprobación declarada</Label>
          <Input id={`sale-fee-approval-date-${draft.id}`} name="approval_date" type="date" max={today} required />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`sale-fee-evidence-reference-${draft.id}`}>Referencia del soporte</Label>
          <Input id={`sale-fee-evidence-reference-${draft.id}`} name="evidence_reference" maxLength={200} required />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`sale-fee-evidence-file-${draft.id}`}>Soporte profesional (PDF, máximo 10 MB)</Label>
          <Input
            id={`sale-fee-evidence-file-${draft.id}`}
            name="evidence_file"
            type="file"
            accept=".pdf,application/pdf"
            required
          />
        </div>
        <p className="text-xs text-muted-foreground sm:col-span-2">
          Estos datos y el documento se registran como declarados; el sistema no verifica autoridad profesional ni firma digital.
          La activación es inmediata y no retroactiva.
        </p>
        <Button type="submit" disabled={pending} className="sm:col-span-2">
          {pending ? "Activando…" : "Activar versión"}
        </Button>
      </form>
    </details>
  );
}

export function SaleFeePolicyDraftCard({
  drafts,
  sources,
  today
}: {
  drafts: Draft[];
  sources: Source[];
  today: string;
}) {
  const { submit, pending } = useToastAction(createSaleFeePolicyDraftAction);
  const defaults = buildSaleFeePolicyDraftRules(sources.map(({ source }) => source)).origin_rules;
  const activeVersion = drafts.find(({ status }) => status === "active");

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cargos de venta F-01/F-02</CardTitle>
        <CardDescription>
          Configura una propuesta versionada por origen. Los borradores no afectan las ventas; la activación aplica solo a ventas nuevas.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {activeVersion ? (
          <div className="rounded-md border border-emerald-600/30 bg-emerald-50 p-3 text-sm dark:bg-emerald-950/20">
            <p className="font-medium">Versión {activeVersion.version} activa</p>
            <p className="text-muted-foreground">
              {activeVersion.activated_at
                ? `Activa desde ${activatedAtLabel(activeVersion.activated_at)} (America/Santo_Domingo).`
                : "La fecha de activación no está disponible."}
            </p>
          </div>
        ) : (
          <p className="rounded-md border p-3 text-sm text-muted-foreground">No hay una versión activa; las ventas siguen sin esta política.</p>
        )}

        <form action={submit} className="space-y-4 rounded-md border p-3">
          <div>
            <h3 className="font-medium">Crear borrador v2</h3>
            <p className="text-xs text-muted-foreground">
              Clasifica los orígenes actuales. Los que queden sin clasificar bloquearán la activación si pueden venderse.
            </p>
          </div>
          {sources.length ? (
            <div className="space-y-3">
              {sources.map(({ source, sellable }, index) => {
                const id = `sale-fee-origin-${index}`;
                return (
                  <div key={source} className="grid gap-2 rounded-md bg-muted/40 p-3 sm:grid-cols-[1fr_1fr] sm:items-center">
                    <div>
                      <p className="text-sm font-medium">{VEHICLE_SOURCE_LABELS[source] ?? source}</p>
                      <p className="text-xs text-muted-foreground">
                        {source}{sellable ? " · puede venderse" : ""}
                      </p>
                      {sellable && defaults[source] == null ? (
                        <p className="text-xs font-medium text-amber-700">Sin clasificar: bloquea la activación</p>
                      ) : null}
                    </div>
                    <div className="grid gap-1">
                      <Label htmlFor={id}>Clasificación</Label>
                      <input type="hidden" name="origin_source" value={source} />
                      <select
                        id={id}
                        name="origin_classification"
                        defaultValue={defaults[source] ?? ""}
                        className="h-10 rounded-md border bg-background px-3 text-sm"
                      >
                        <option value="">Pendiente de clasificar</option>
                        {Object.entries(ORIGIN_CLASS_LABELS).map(([value, label]) => (
                          <option key={value} value={value}>{label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No hay vehículos con origen registrado en este concesionario.</p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="sale-fee-proposed-from">Vigencia propuesta desde</Label>
              <Input id="sale-fee-proposed-from" name="proposed_valid_from" type="date" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sale-fee-proposed-until">Vigencia propuesta hasta</Label>
              <Input id="sale-fee-proposed-until" name="proposed_valid_until" type="date" />
            </div>
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? "Guardando…" : "Guardar borrador"}
          </Button>
        </form>

        {drafts.length ? (
          <ul className="divide-y rounded-md border">
            {drafts.map((draft) => {
              const rules = policyRules(draft.rules);
              const schemaVersion = rules.schema_version;
              const statusLabel = draft.status === "active"
                ? "Activa"
                : draft.status === "superseded"
                  ? "Reemplazada"
                  : schemaVersion === 1
                    ? "Borrador v1 legado · no activable"
                    : "Borrador";
              return (
                <li key={draft.id} className="px-3 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">Versión {draft.version} · {statusLabel}</span>
                    <span className="text-muted-foreground">
                      Propuesta: {draft.proposed_valid_from ?? "sin inicio"} — {draft.proposed_valid_until ?? "sin fin"}
                    </span>
                    <time className="text-xs text-muted-foreground" dateTime={draft.created_at}>
                      Guardado {activatedAtLabel(draft.created_at)}
                    </time>
                  </div>
                  {draft.status === "draft" && schemaVersion === 2 ? (
                    <DraftActivationForm draft={draft} today={today} />
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Aún no hay versiones guardadas.</p>
        )}
      </CardContent>
    </Card>
  );
}
