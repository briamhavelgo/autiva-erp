"use client";

import { useActionState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { DOCUMENT_STAGE_LABELS, type DocumentStage, type ModalityChecklist } from "@/lib/sale-document-checklist";
import { groupDossier, type DossierDocument } from "@/lib/sale-document-dossier";
import { uploadSaleDocumentAction } from "./documents-actions";

function sizeLabel(size: number | null): string {
  return size ? ` · ${Math.max(1, Math.round(size / 1024))} KB` : "";
}

export function SaleDocumentsPanel({
  orderId,
  documents,
  checklists,
  pendingStages,
  canReadDocuments
}: {
  orderId: string;
  documents: DossierDocument[];
  checklists: ModalityChecklist[];
  pendingStages: Record<DocumentStage, string[]>;
  /** false cuando RLS oculta los documentos a este rol: lo recibido no se puede comprobar desde aquí. */
  canReadDocuments: boolean;
}) {
  const [state, action, pending] = useActionState(uploadSaleDocumentAction, {});
  const groups = groupDossier(documents);
  const blockedStages = canReadDocuments ? (Object.keys(DOCUMENT_STAGE_LABELS) as DocumentStage[]).filter((stage) => pendingStages[stage].length > 0) : [];

  return (
    <div className="space-y-4">
      <form action={action} className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input type="hidden" name="order_id" value={orderId} />
        <div className="space-y-2">
          <Label htmlFor="sale-document-code">Tipo de documento</Label>
          <Select name="sale_document_code" required>
            <SelectTrigger id="sale-document-code"><SelectValue placeholder="Selecciona un tipo de documento" /></SelectTrigger>
            <SelectContent>
              {Object.entries(SALE_DOCUMENT_LABELS).map(([code, label]) => (
                <SelectItem key={code} value={code}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="sale-document-title">Título (opcional)</Label>
          <Input id="sale-document-title" name="title" placeholder="Contrato firmado" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="sale-document-file">Archivo</Label>
          <Input id="sale-document-file" name="file" type="file" required />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" disabled={pending}>
            {pending ? "Subiendo..." : "Agregar documento"}
          </Button>
          {state.error ? <p className="mt-2 text-sm text-destructive">{state.error}</p> : null}
          {state.success ? <p className="mt-2 text-sm text-muted-foreground">{state.success}</p> : null}
        </div>
      </form>

      <div className="space-y-3">
        <p className="font-medium">Checklist documental</p>
        {!canReadDocuments ? (
          <div role="status" className="rounded-lg border p-3 text-xs">
            <p className="font-medium">No tienes permiso para ver los documentos de la venta</p>
            <p className="mt-1 text-muted-foreground">
              Desde tu rol no se puede comprobar cuáles ya se recibieron. La lista muestra solo lo que se requiere; pide a gerencia que revise lo pendiente.
            </p>
          </div>
        ) : null}
        {blockedStages.length > 0 ? (
          <div role="status" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
            <p className="font-medium">Documentos que todavía bloquean el avance de esta venta</p>
            <ul className="mt-1 space-y-1">
              {blockedStages.map((stage) => (
                <li key={stage}><span className="font-medium">Para {DOCUMENT_STAGE_LABELS[stage].toLowerCase()}:</span> {pendingStages[stage].join(" · ")}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {checklists.map((checklist) => (
          <section key={checklist.modality} aria-label={checklist.label} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{checklist.label}</p>
              <p className="text-xs text-muted-foreground">
                {checklist.source === "policy" ? `Política activa v${checklist.policyVersion}` : checklist.modality === "bank_trade_in" ? "Lista D2 de la permuta (no bloquea todavía)" : "Vista previa de D2 (sin política activa: no bloquea)"}
                {" · "}{canReadDocuments ? `${checklist.received} de ${checklist.items.length} recibidos` : `${checklist.items.length} requeridos`}
              </p>
            </div>
            <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
              {checklist.items.map((item) => (
                <li key={item.code} className="flex items-start justify-between gap-2">
                  {canReadDocuments ? (
                    <>
                      <span className={item.received ? "" : "text-muted-foreground"}>{item.received ? "✓" : "○"} {item.label}</span>
                      <span className={item.received ? "shrink-0 text-green-700" : "shrink-0 text-amber-700"}>
                        {item.received
                          ? `Recibido${item.currentVersion && item.currentVersion > 1 ? ` · v${item.currentVersion}` : ""}${item.lastReceivedAt ? ` · ${fmtDate(item.lastReceivedAt)}` : ""}`
                          : `Pendiente${item.stages.length > 0 ? ` · bloquea ${item.stages.map((stage) => DOCUMENT_STAGE_LABELS[stage].toLowerCase()).join(", ")}` : ""}`}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>○ {item.label}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {item.stages.length > 0 ? `Requerido · ${item.stages.map((stage) => DOCUMENT_STAGE_LABELS[stage].toLowerCase()).join(", ")}` : "Requerido"}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <p className="text-xs text-muted-foreground">
          Las modalidades salen de la orden (financieras y crédito del dealer). El estado «aprobado» por documento y las excepciones autorizadas dependen de una regla del negocio y todavía no existen.
        </p>
      </div>

      {groups.length > 0 ? (
        <div className="space-y-2">
          <p className="font-medium">Documentos y versiones</p>
          <ul className="space-y-2 text-sm">
            {groups.map((group) => (
              <li key={group.current.id} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <a className="font-medium underline-offset-4 hover:underline" href={`/api/documents/${group.current.id}`} target="_blank" rel="noreferrer">
                      {group.current.name}
                    </a>
                    <p className="text-xs">
                      {group.label}
                      {group.code ? <span className="ml-2 rounded bg-muted px-1.5 py-0.5 font-medium">v{group.current.version}{group.history.length > 0 ? " · vigente" : ""}</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">{fmtDate(group.current.created_at)}{sizeLabel(group.current.size)}</p>
                  </div>
                </div>
                {group.history.length > 0 ? (
                  <details className="mt-2 text-xs">
                    <summary className="cursor-pointer text-muted-foreground">Versiones anteriores ({group.history.length})</summary>
                    <ul className="mt-1 space-y-1">
                      {group.history.map((previous) => (
                        <li key={previous.id} className="flex flex-wrap items-center justify-between gap-2">
                          <a className="underline-offset-4 hover:underline" href={`/api/documents/${previous.id}`} target="_blank" rel="noreferrer">
                            v{previous.version} · {previous.name}
                          </a>
                          <span className="text-muted-foreground">{fmtDate(previous.created_at)}{sizeLabel(previous.size)}</span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : canReadDocuments ? (
        <p className="text-sm text-muted-foreground">Aún no hay documentos vinculados a esta orden.</p>
      ) : null}
    </div>
  );
}
