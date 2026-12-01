"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, Clock, Download, FilePlus2, FileText, RefreshCw, Save, Upload, X } from "lucide-react";
import { Badge, Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import {
  COMPLIANCE_STATUS_LABELS,
  FULFILLMENT_LABELS,
  PROCESS_LABELS,
  STAGE_LABELS,
  getAllowedManualFields,
  mergeCatalogRulesWithDatabase,
  resolveApplicableDocuments,
  resolveApplicableEvidences,
  type ComplianceStatus,
  type DocumentFingerprintData,
  type DocumentStage,
  type GlobalDocumentDefinition,
  type PersistedDbTemplateRule,
  type SaleOperationContext
} from "@/lib/document-process-rules";
import { getVariableLabel } from "@/lib/document-template-studio-shared";
import { fmtDate } from "@/lib/format";
import {
  MISSING_VARIABLE_GUIDANCE,
  findMissingTemplateVariables,
  isArtifactSnapshotStaleWithManualFields
} from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS, SALE_DOCUMENT_TRADE_IN_GATE_CODES } from "@/lib/sale-document-requirements";
import type { ModalityChecklist } from "@/lib/sale-document-checklist";
import { groupDossier } from "@/lib/sale-document-dossier";
import { activeDocumentStage, exceptionStagesFor, splitPendingStages } from "@/lib/sale-document-stage-view";
import { grantSaleDocumentExceptionAction } from "../actions";
import { reviewSaleDocumentAction, updateSaleOperationContextAction, uploadSaleDocumentAction } from "./documents-actions";

interface SaleDocument {
  id: string;
  name: string;
  mime: string | null;
  size: number | null;
  created_at: string;
  sale_document_code: string | null;
  version: number;
  is_current: boolean;
  review_status?: string;
  review_notes?: string | null;
  is_signed_copy?: boolean;
  is_external_evidence?: boolean;
  artifact_id?: string | null;
}

interface SaleArtifact {
  id: string;
  documentCode: string;
  versionNo: number;
  generatedAt: string;
  snapshot: Record<string, unknown>;
}

interface ComplianceRow {
  document_code: string;
  status: string;
  review_status: string;
  review_notes: string | null;
  is_stale: boolean;
  latest_artifact_id: string | null;
  signed_document_id: string | null;
}

const STAGES: DocumentStage[] = ["before_confirm", "before_invoice", "before_delivery", "post_delivery"];

function resolveComplianceStatus(
  doc: GlobalDocumentDefinition,
  compliance: ComplianceRow | undefined,
  latestArtifact: SaleArtifact | null,
  attachedDocs: SaleDocument[],
  isStale: boolean
): ComplianceStatus {
  if (isStale || compliance?.is_stale) return "outdated";
  if (compliance?.status && compliance.status in COMPLIANCE_STATUS_LABELS) {
    return compliance.status as ComplianceStatus;
  }
  const latestAttachment = attachedDocs.find((d) => d.review_status !== "superseded");
  if (latestAttachment) {
    if (latestAttachment.review_status === "accepted") return "accepted";
    if (latestAttachment.review_status === "rejected") return "rejected";
    return "signed_pending_review";
  }
  if (latestArtifact) {
    return doc.requiresSignature ? "pending_signature" : "generated";
  }
  return doc.fulfillmentMode === "external_evidence" ? "pending_evidence" : "pending_generation";
}

function DocumentRow({
  doc,
  orderId,
  canEdit,
  attachedDocs,
  latestArtifact,
  compliance,
  isStale,
  requiredVars,
  knownVariables
}: {
  doc: GlobalDocumentDefinition;
  orderId: string;
  canEdit: boolean;
  attachedDocs: SaleDocument[];
  latestArtifact: SaleArtifact | null;
  compliance: ComplianceRow | undefined;
  isStale: boolean;
  requiredVars: string[];
  knownVariables: Record<string, string>;
}) {
  const router = useRouter();
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [showMissingForm, setShowMissingForm] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [reviewState, reviewAction, reviewing] = useActionState(reviewSaleDocumentAction, {});

  const allowedManual = getAllowedManualFields(doc.code);
  const missingVars = doc.fulfillmentMode === "generable" ? findMissingTemplateVariables(requiredVars, knownVariables) : [];
  const missingProtected = missingVars.filter((k) => !Object.prototype.hasOwnProperty.call(allowedManual, k));
  const missingManual = missingVars.filter((k) => Object.prototype.hasOwnProperty.call(allowedManual, k));
  const unresolvedManual = missingManual.filter((k) => !extras[k]?.trim());

  const status = resolveComplianceStatus(doc, compliance, latestArtifact, attachedDocs, isStale);
  const isAccepted = status === "accepted" || (status === "generated" && !doc.requiresSignature);
  const latestAttachment = attachedDocs.find((d) => d.review_status !== "superseded") ?? null;

  async function handleGeneratePdf() {
    setGenError(null);
    setGenerating(true);
    try {
      const requestId = crypto.randomUUID();
      const response = await fetch(`/api/sales/${orderId}/documents/${doc.code}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, manualFields: extras })
      });
      if (!response.ok) {
        const msg = await response.text();
        setGenError(msg || "No se pudo emitir el documento.");
        return;
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, "_blank", "noopener,noreferrer");
      router.refresh();
    } catch {
      setGenError("Error de red al emitir el documento.");
    } finally {
      setGenerating(false);
    }
  }

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {isAccepted ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span className="font-medium text-sm">{doc.name}</span>
            <Badge
              variant={status === "rejected" ? "destructive" : isAccepted ? "default" : "secondary"}
              className="text-[10px]"
            >
              {COMPLIANCE_STATUS_LABELS[status]}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {PROCESS_LABELS[doc.processCode]}
            </Badge>
            <Badge variant="outline" className="text-[10px]">
              {FULFILLMENT_LABELS[doc.fulfillmentMode]}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Firmantes: {doc.requiredSigners.join(", ")}
            {doc.notes ? ` · ${doc.notes}` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {latestArtifact ? (
            <Button asChild size="sm" variant="outline" className="h-7 px-2 text-xs">
              <a
                href={`/api/sales/${orderId}/documents/${doc.code}/pdf?artifact_id=${latestArtifact.id}`}
                target="_blank"
                rel="noreferrer"
              >
                <Download className="mr-1 h-3.5 w-3.5" />
                PDF v{latestArtifact.versionNo}
              </a>
            </Button>
          ) : null}

          {canEdit && doc.fulfillmentMode === "generable" ? (
            missingProtected.length > 0 ? (
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled>
                Faltan datos ERP ({missingProtected.length})
              </Button>
            ) : unresolvedManual.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant={showMissingForm ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                onClick={() => setShowMissingForm((prev) => !prev)}
              >
                <FilePlus2 className="mr-1 h-3.5 w-3.5" />
                Completar ({unresolvedManual.length}) y emitir
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant={isStale ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                disabled={generating}
                onClick={handleGeneratePdf}
              >
                {isStale ? <RefreshCw className="mr-1 h-3.5 w-3.5" /> : <FileText className="mr-1 h-3.5 w-3.5" />}
                {generating ? "Emitiendo..." : latestArtifact ? (isStale ? "Regenerar PDF" : "Nueva versión") : "Emitir PDF"}
              </Button>
            )
          ) : null}
        </div>
      </div>

      {missingProtected.length > 0 ? (
        <div className="rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          Completa en el ERP antes de emitir:{" "}
          {missingProtected.map((k) => `${getVariableLabel(k)} (${MISSING_VARIABLE_GUIDANCE[k] ?? "Registro ERP"})`).join(" · ")}
        </div>
      ) : null}

      {isStale ? (
        <div className="flex items-center gap-2 rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Los datos relevantes de este documento cambiaron tras emitir v{latestArtifact?.versionNo}. Regenera y vuelve a firmar si aplica.</span>
        </div>
      ) : null}

      {status === "rejected" && (compliance?.review_notes || latestAttachment?.review_notes) ? (
        <div className="rounded bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive border border-destructive/30">
          Rechazado: {compliance?.review_notes || latestAttachment?.review_notes}
        </div>
      ) : null}

      {genError ? (
        <div className="rounded bg-destructive/10 px-2.5 py-1.5 text-xs text-destructive border border-destructive/30">
          {genError}
        </div>
      ) : null}

      {showMissingForm && missingManual.length > 0 ? (
        <div className="rounded-md bg-muted/40 p-2.5 space-y-2 border">
          <p className="text-xs font-medium">
            Completa únicamente los datos complementarios permitidos para emitir <strong>{doc.name}</strong>:
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {missingManual.map((key) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`missing-${doc.code}-${key}`} className="text-xs">
                  {allowedManual[key]?.label ?? getVariableLabel(key)}
                </Label>
                <Input
                  id={`missing-${doc.code}-${key}`}
                  value={extras[key] ?? ""}
                  onChange={(e) => setExtras((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder={`Ingresa ${(allowedManual[key]?.label ?? getVariableLabel(key)).toLowerCase()}`}
                  className="h-8 text-xs"
                />
              </div>
            ))}
          </div>
          {unresolvedManual.length === 0 && missingProtected.length === 0 ? (
            <Button type="button" size="sm" className="h-7 px-3 text-xs" disabled={generating} onClick={handleGeneratePdf}>
              {generating ? "Emitiendo..." : "Emitir PDF sin variables pendientes"}
            </Button>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Completa los {unresolvedManual.length} campo(s) restantes para habilitar la emisión.
            </p>
          )}
        </div>
      ) : null}

      {attachedDocs.length > 0 ? (
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
            <span className="font-medium">Adjuntos en expediente:</span>
            {attachedDocs.map((d) => (
              <a key={d.id} href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                {d.name} ({d.review_status === "accepted" ? "aceptado" : d.review_status === "rejected" ? "rechazado" : d.review_status === "superseded" ? "sustituido" : "pendiente revisión"})
              </a>
            ))}
          </div>
          {canEdit && latestAttachment && latestAttachment.review_status === "pending_review" ? (
            <div className="flex flex-wrap items-center gap-2 rounded border bg-muted/20 p-2">
              <form action={reviewAction} className="inline-flex">
                <input type="hidden" name="order_id" value={orderId} />
                <input type="hidden" name="document_code" value={doc.code} />
                <input type="hidden" name="document_id" value={latestAttachment.id} />
                <input type="hidden" name="decision" value="accepted" />
                <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={reviewing}>
                  <Check className="mr-1 h-3.5 w-3.5 text-emerald-600" />
                  Aceptar firma / copia
                </Button>
              </form>
              <form action={reviewAction} className="flex flex-wrap items-center gap-1.5">
                <input type="hidden" name="order_id" value={orderId} />
                <input type="hidden" name="document_code" value={doc.code} />
                <input type="hidden" name="document_id" value={latestAttachment.id} />
                <input type="hidden" name="decision" value="rejected" />
                <Input
                  name="review_notes"
                  value={rejectNotes}
                  onChange={(e) => setRejectNotes(e.target.value)}
                  placeholder="Motivo de rechazo..."
                  className="h-7 w-44 text-xs"
                />
                <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs text-destructive" disabled={reviewing}>
                  <X className="mr-1 h-3.5 w-3.5" />
                  Rechazar
                </Button>
              </form>
              {reviewState.error ? <span className="text-xs text-destructive">{reviewState.error}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function SaleDocumentsPanel({
  orderId,
  orderStatus,
  canEdit,
  documents,
  artifacts,
  complianceRows,
  dbTemplates,
  initialContext,
  knownVariables,
  fingerprintData,
  templateRequiredVars,
  checklists,
  pendingStages,
  canReadDocuments,
  canManageExceptions,
  exceptionReadError
}: {
  orderId: string;
  orderStatus: string;
  canEdit: boolean;
  documents: SaleDocument[];
  artifacts: SaleArtifact[];
  complianceRows: ComplianceRow[];
  dbTemplates: PersistedDbTemplateRule[];
  initialContext: SaleOperationContext;
  knownVariables: Record<string, string>;
  fingerprintData: DocumentFingerprintData;
  templateRequiredVars: Record<string, string[]>;
  checklists: ModalityChecklist[];
  pendingStages: Partial<Record<DocumentStage, string[]>>;
  canReadDocuments: boolean;
  canManageExceptions: boolean;
  exceptionReadError: boolean;
}) {
  const catalogDocs = mergeCatalogRulesWithDatabase(dbTemplates);
  const [state, action, pending] = useActionState(uploadSaleDocumentAction, {});
  const [ctxState, ctxAction, ctxPending] = useActionState(updateSaleOperationContextAction, {});
  const [exceptionState, exceptionAction, exceptionPending] = useActionState(grantSaleDocumentExceptionAction, {});
  const [ctx, setCtx] = useState<SaleOperationContext>(initialContext);
  const [selectedCode, setSelectedCode] = useState("");
  const [selectedArtifactId, setSelectedArtifactId] = useState("");
  const [, startTransition] = useTransition();

  const applicableDocs = resolveApplicableDocuments(ctx, catalogDocs);
  const applicableEvidences = resolveApplicableEvidences(ctx, catalogDocs);
  const activeStage = activeDocumentStage(orderStatus);
  const dossierGroups = groupDossier(documents);
  const blockedStages = canReadDocuments
    ? (Object.keys(STAGE_LABELS) as DocumentStage[]).filter((stage) => (pendingStages[stage] ?? []).length > 0)
    : [];
  // Lo que bloquea el paso actual va aparte de lo que se pedirá en etapas siguientes.
  const { current: blockingNow, other: pendingLater } = splitPendingStages(blockedStages, activeStage);

  const selectedDocDef = catalogDocs.find((d) => d.code === selectedCode) ?? null;
  const selectedDocArtifacts = selectedCode ? artifacts.filter((a) => a.documentCode === selectedCode) : [];
  const requiresExplicitArtifact = Boolean(
    selectedDocDef && selectedDocDef.fulfillmentMode === "generable" && selectedDocDef.requiresSignature
  );

  const missingDocNames = activeStage
    ? [
        ...applicableDocs
          .filter((doc) => {
            if (doc.stage !== activeStage) return false;
            const compliance = complianceRows.find((c) => c.document_code === doc.code);
            const attachedDocs = documents.filter((d) => d.sale_document_code === doc.code);
            const latestArtifact = artifacts.find((a) => a.documentCode === doc.code) ?? null;
            const stale = latestArtifact
              ? isArtifactSnapshotStaleWithManualFields(doc.code, latestArtifact.snapshot, knownVariables, fingerprintData)
              : false;
            const status = resolveComplianceStatus(doc, compliance, latestArtifact, attachedDocs, stale);
            return !(status === "accepted" || (status === "generated" && !doc.requiresSignature));
          })
          .map((d) => d.name),
        ...applicableEvidences
          .filter((ev) => {
            if (ev.stage !== activeStage) return false;
            const compliance = complianceRows.find((c) => c.document_code === ev.code);
            if (compliance?.is_stale) return true;
            if (compliance?.status === "accepted") return false;
            const evDocs = documents.filter((d) => d.sale_document_code === ev.code && d.review_status !== "superseded");
            return !evDocs.some((d) => d.review_status === "accepted");
          })
          .map((e) => e.name)
      ]
    : [];

  const uploadOptions = (() => {
    const map = new Map<string, string>();
    for (const [code, label] of Object.entries(SALE_DOCUMENT_LABELS)) {
      if (code !== "contrato_venta_blanco") map.set(code, label);
    }
    for (const doc of catalogDocs) {
      if (doc.code !== "contrato_venta_blanco") map.set(doc.code, doc.name);
    }
    return Array.from(map.entries());
  })();

  function submitPersistedContext(nextCtx: SaleOperationContext) {
    setCtx(nextCtx);
    if (!canEdit) return;
    startTransition(() => {
      const fd = new FormData();
      fd.set("order_id", orderId);
      fd.set("process", nextCtx.process);
      fd.set("has_discount", nextCtx.hasDiscount ? "1" : "0");
      fd.set("has_bank_check_or_commission", nextCtx.hasBankCheckOrCommission ? "1" : "0");
      fd.set("has_pending_registration", nextCtx.hasPendingRegistration ? "1" : "0");
      fd.set("credit_approved", nextCtx.creditApproved ? "1" : "0");
      ctxAction(fd);
    });
  }

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Checklist documental</p>
        {exceptionReadError ? (
          <div role="status" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
            No se pudieron consultar las excepciones vigentes; vuelve a cargar la ficha para verificar su alcance.
          </div>
        ) : null}
        {exceptionState.error ? <p role="alert" className="text-sm text-destructive">{exceptionState.error}</p> : null}
        {exceptionState.success ? <p role="status" className="text-sm text-emerald-700">{exceptionState.success}</p> : null}
        {!canReadDocuments ? (
          <div role="status" className="rounded-lg border p-3 text-xs">
            No tienes permiso para comprobar desde aquí cuáles documentos ya se recibieron.
          </div>
        ) : null}
        {blockingNow.length > 0 ? (
          <div role="status" className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
            <p className="font-medium">Documentos que bloquean este paso</p>
            <ul className="mt-1 space-y-1">
              {blockingNow.map((stage) => (
                <li key={stage}><span className="font-medium">{STAGE_LABELS[stage]}:</span> {(pendingStages[stage] ?? []).join(" · ")}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {pendingLater.length > 0 ? (
          <div role="status" className="rounded-lg border p-3 text-xs text-muted-foreground">
            <p className="font-medium">Se pedirán en otras etapas (no bloquean este paso)</p>
            <ul className="mt-1 space-y-1">
              {pendingLater.map((stage) => (
                <li key={stage}><span className="font-medium">{STAGE_LABELS[stage]}:</span> {(pendingStages[stage] ?? []).join(" · ")}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {checklists.map((checklist) => (
          <section key={checklist.modality} aria-label={checklist.label} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium">{checklist.label}</p>
              <p className="text-xs text-muted-foreground">
                {checklist.source === "policy"
                  ? `Política activa v${checklist.policyVersion}`
                  : checklist.source === "catalog"
                    ? "Vista D2 y gates activos del catálogo"
                    : "Vista previa; no bloquea"}
                {" · "}{canReadDocuments ? `${checklist.received} de ${checklist.items.length} recibidos` : `${checklist.items.length} requeridos`}
              </p>
            </div>
            <ul className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
              {checklist.items.map((item) => (
                <li key={item.code} className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                  <span className={canReadDocuments && item.reviewStatus !== "accepted" ? "text-muted-foreground" : ""}>
                    {canReadDocuments ? (item.reviewStatus === "accepted" ? "✓" : "◌") : "◌"} {item.label}
                  </span>
                  <span className="shrink-0 text-muted-foreground">
                    {checklist.source === "policy"
                      && item.stages.length === 0
                      && SALE_DOCUMENT_TRADE_IN_GATE_CODES.includes(item.code as (typeof SALE_DOCUMENT_TRADE_IN_GATE_CODES)[number])
                      ? "Vista previa; no bloquea"
                      : canReadDocuments && item.received
                      ? `${item.statusLabel}${item.currentVersion ? ` · v${item.currentVersion}` : ""}`
                      : canReadDocuments
                        ? item.statusLabel
                      : item.stages.length > 0
                         ? `Requerido · ${item.stages.map((stage) => STAGE_LABELS[stage].toLowerCase()).join(", ")}`
                        : "Requerido"}
                  </span>
                  </div>
                  {canManageExceptions ? item.exceptions.map((exception) => (
                    <p key={exception.id} className="rounded bg-muted p-2 text-xs">
                      Excepción vigente para {STAGE_LABELS[exception.stage]}: {exception.reason}
                      {" · Autorizada por perfil "}{exception.actorProfileId}
                      {" · "}<time dateTime={exception.createdAt}>{fmtDate(exception.createdAt)}</time>
                    </p>
                  )) : null}
                  {canManageExceptions && item.reviewStatus !== "accepted" && exceptionStagesFor(item.stages, activeStage)
                    .filter((stage) => !item.exceptions.some((exception) => exception.stage === stage))
                    .map((stage) => {
                      const reasonId = `exception-${orderId}-${checklist.modality}-${item.code}-${stage}`;
                      return (
                        <form key={stage} action={exceptionAction} className="space-y-2 rounded border p-2">
                          <input type="hidden" name="order_id" value={orderId} />
                          <input type="hidden" name="stage" value={stage} />
                          <input type="hidden" name="document_code" value={item.code} />
                          <label htmlFor={reasonId} className="block font-medium">
                            Motivo de excepción para {STAGE_LABELS[stage].toLowerCase()} (obligatorio)
                          </label>
                          <textarea
                            id={reasonId}
                            name="reason"
                            required
                            minLength={3}
                            maxLength={1000}
                            rows={2}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                          />
                          <Button type="submit" size="sm" disabled={exceptionPending}>
                            {exceptionPending ? "Guardando…" : "Autorizar excepción"}
                          </Button>
                        </form>
                      );
                    })}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {/* Contexto operativo persistido */}
      <div className="rounded-lg border bg-muted/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium text-sm">Reglas del expediente por proceso y modalidades combinadas</p>
            <p className="text-xs text-muted-foreground">
              Procedencia del vehículo: <strong>{ctx.vehicleSource}</strong> · Pago:{" "}
              <strong>{ctx.paymentMode === "cash" ? "Contado" : ctx.paymentMode === "internal_financing" ? "Financiamiento interno" : "Banco / Financiera"}</strong>
              {ctx.hasInternalAdditional ? " + Completivo interno" : ""} · Flujo:{" "}
              <strong>{ctx.process === "recovery" ? "Recuperación por incumplimiento" : "Venta normal"}</strong>
            </p>
          </div>
          {canEdit ? (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={ctx.process === "sale" ? "default" : "outline"}
                className="h-7 px-2.5 text-xs"
                disabled={ctxPending}
                onClick={() => submitPersistedContext({ ...ctx, process: "sale" })}
              >
                Flujo venta
              </Button>
              <Button
                type="button"
                size="sm"
                variant={ctx.process === "recovery" ? "destructive" : "outline"}
                className="h-7 px-2.5 text-xs"
                disabled={ctxPending}
                onClick={() => submitPersistedContext({ ...ctx, process: "recovery" })}
              >
                Flujo recuperación
              </Button>
            </div>
          ) : null}
        </div>

        {ctx.process === "sale" ? (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <Checkbox
                checked={Boolean(ctx.hasDiscount)}
                disabled={!canEdit || ctxPending}
                onCheckedChange={(v) => submitPersistedContext({ ...ctx, hasDiscount: Boolean(v) })}
              />
              Descuento acordado
            </label>
            <label className="flex items-center gap-1.5">
              <Checkbox
                checked={Boolean(ctx.hasBankCheckOrCommission)}
                disabled={!canEdit || ctxPending}
                onCheckedChange={(v) => submitPersistedContext({ ...ctx, hasBankCheckOrCommission: Boolean(v) })}
              />
              Cheque / comisión banco
            </label>
            <label className="flex items-center gap-1.5">
              <Checkbox
                checked={Boolean(ctx.hasPendingRegistration)}
                disabled={!canEdit || ctxPending}
                onCheckedChange={(v) => submitPersistedContext({ ...ctx, hasPendingRegistration: Boolean(v) })}
              />
              Matrícula / traspaso pendiente
            </label>
            {ctxPending ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Save className="h-3 w-3" /> Guardando contexto...
              </span>
            ) : null}
            {ctxState.error ? <span className="text-destructive">{ctxState.error}</span> : null}
          </div>
        ) : null}

        {activeStage && ctx.process === "sale" ? (
          <div className="rounded border bg-background px-3 py-2 text-xs">
            {missingDocNames.length === 0 ? (
              <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                Etapa actual ({STAGE_LABELS[activeStage]}): todos los documentos requeridos cumplen generación, firma y revisión.
              </span>
            ) : (
              <span className="text-amber-800 dark:text-amber-300">
                Faltan <strong>{missingDocNames.length}</strong> requisito(s) por completar/aprobar en{" "}
                <strong>{STAGE_LABELS[activeStage]}</strong>:{" "}
                {missingDocNames.join(", ")}.
              </span>
            )}
          </div>
        ) : null}
      </div>

      {/* Documentos agrupados por etapa */}
      <div className="space-y-4">
        {STAGES.map((stage) => {
          const docsInStage = applicableDocs.filter((d) => d.stage === stage);
          if (docsInStage.length === 0) return null;
          return (
            <div key={stage} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {STAGE_LABELS[stage]} ({docsInStage.length})
              </h3>
              <div className="space-y-2">
                {docsInStage.map((doc) => {
                  const attachedDocs = documents.filter((d) => d.sale_document_code === doc.code);
                  const latestArtifact = artifacts.find((a) => a.documentCode === doc.code) ?? null;
                  const compliance = complianceRows.find((c) => c.document_code === doc.code);
                  const stale = latestArtifact
                    ? isArtifactSnapshotStaleWithManualFields(doc.code, latestArtifact.snapshot, knownVariables, fingerprintData)
                    : false;
                  return (
                    <DocumentRow
                      key={doc.code}
                      doc={doc}
                      orderId={orderId}
                      canEdit={canEdit}
                      attachedDocs={attachedDocs}
                      latestArtifact={latestArtifact}
                      compliance={compliance}
                      isStale={stale}
                      requiredVars={templateRequiredVars[doc.code] ?? []}
                      knownVariables={knownVariables}
                    />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Evidencias externas del expediente */}
      {applicableEvidences.length > 0 ? (
        <div className="rounded-lg border border-dashed p-3 space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Evidencias externas y trámites requeridos en el expediente
          </p>
          <div className="space-y-2">
            {applicableEvidences.map((ev) => {
              const evDocs = documents.filter((d) => d.sale_document_code === ev.code);
              const evCompliance = complianceRows.find((c) => c.document_code === ev.code);
              const evDef: GlobalDocumentDefinition = {
                code: ev.code,
                name: ev.name,
                family: "formularios",
                parentCode: null,
                variantCode: null,
                processCode: ev.processCode,
                stage: ev.stage,
                fulfillmentMode: "external_evidence",
                requiresGeneration: false,
                requiresSignature: false,
                requiresExternalEvidence: true,
                requiredSigners: [ev.responsible],
                defaultModality: "general",
                fileName: null,
                notes: `${STAGE_LABELS[ev.stage]}${ev.stage === "post_delivery" ? " (no bloquea entrega)" : ""} · Responsable: ${ev.responsible}`,
                applies: ev.applies
              };
              return (
                <DocumentRow
                  key={ev.code}
                  doc={evDef}
                  orderId={orderId}
                  canEdit={canEdit}
                  attachedDocs={evDocs}
                  latestArtifact={null}
                  compliance={evCompliance}
                  isStale={Boolean(evCompliance?.is_stale)}
                  requiredVars={[]}
                  knownVariables={knownVariables}
                />
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Formulario para adjuntar copia firmada o evidencia externa */}
      {canEdit ? (
        <form action={action} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_auto]">
          <input type="hidden" name="order_id" value={orderId} />
          <div className="space-y-1.5">
            <Label htmlFor="sale-document-code" className="text-xs">Adjuntar documento firmado o evidencia externa</Label>
            <Select
              name="sale_document_code"
              value={selectedCode}
              onValueChange={(val) => {
                setSelectedCode(val);
                const firstArtifact = artifacts.find((a) => a.documentCode === val);
                setSelectedArtifactId(firstArtifact?.id ?? "");
              }}
              required
            >
              <SelectTrigger id="sale-document-code"><SelectValue placeholder="Selecciona un documento o evidencia" /></SelectTrigger>
              <SelectContent>
                {uploadOptions.map(([code, label]) => (
                  <SelectItem key={code} value={code}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {requiresExplicitArtifact ? (
            <div className="space-y-1.5">
              <Label htmlFor="sale-document-artifact" className="text-xs">Emisión generada que se firmó</Label>
              {selectedDocArtifacts.length > 0 ? (
                <Select name="artifact_id" value={selectedArtifactId} onValueChange={setSelectedArtifactId} required>
                  <SelectTrigger id="sale-document-artifact"><SelectValue placeholder="Selecciona la versión emitida" /></SelectTrigger>
                  <SelectContent>
                    {selectedDocArtifacts.map((art) => (
                      <SelectItem key={art.id} value={art.id}>
                        v{art.versionNo} · {fmtDate(art.generatedAt)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-xs text-amber-700 pt-1">
                  Emite primero el PDF del documento para poder vincular su copia firmada.
                </p>
              )}
            </div>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="sale-document-title" className="text-xs">Título (opcional)</Label>
            <Input id="sale-document-title" name="title" placeholder="Contrato firmado / Evidencia" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sale-document-file" className="text-xs">Archivo (.pdf, imagen, .docx)</Label>
            <Input id="sale-document-file" name="file" type="file" required />
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" disabled={pending}>
              <Upload className="mr-1.5 h-4 w-4" />
              {pending ? "Subiendo..." : "Adjuntar al expediente"}
            </Button>
          </div>
          {state.error ? <p className="sm:col-span-2 text-xs text-destructive">{state.error}</p> : null}
          {state.success ? <p className="sm:col-span-2 text-xs text-muted-foreground">{state.success}</p> : null}
        </form>
      ) : null}

      {dossierGroups.length > 0 ? (
        <ul className="space-y-2 text-sm">
          {dossierGroups.map((group) => (
            <li key={group.current.id} className="rounded-lg border p-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <a className="font-medium underline-offset-4 hover:underline" href={`/api/documents/${group.current.id}`} target="_blank" rel="noreferrer">{group.current.name}</a>
                  <p className="text-xs text-muted-foreground">
                    {group.label}{group.code ? ` · v${group.current.version}${group.history.length ? " · vigente" : ""}` : ""}
                    {" · "}{fmtDate(group.current.created_at)}
                    {group.current.size ? ` · ${Math.max(1, Math.round(group.current.size / 1024))} KB` : ""}
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  {documents.find((document) => document.id === group.current.id)?.review_status === "accepted"
                    ? "Aceptado"
                    : documents.find((document) => document.id === group.current.id)?.review_status === "rejected"
                      ? "Rechazado"
                      : "Pendiente revisión"}
                </Badge>
              </div>
              {group.history.length > 0 ? (
                <details className="mt-2 text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Versiones anteriores ({group.history.length})</summary>
                  <ul className="mt-1 space-y-1">
                    {group.history.map((previous) => (
                      <li key={previous.id}>
                        <a className="underline-offset-4 hover:underline" href={`/api/documents/${previous.id}`} target="_blank" rel="noreferrer">v{previous.version} · {previous.name}</a>
                        <span className="ml-2 text-muted-foreground">{fmtDate(previous.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay archivos adjuntos vinculados a esta orden.</p>
      )}
    </div>
  );
}
