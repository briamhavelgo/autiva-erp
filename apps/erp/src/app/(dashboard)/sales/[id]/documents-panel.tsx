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
  isDocumentArtifactStale,
  resolveApplicableDocuments,
  resolveApplicableEvidences,
  type ComplianceStatus,
  type DocumentFingerprintData,
  type DocumentStage,
  type GlobalDocumentDefinition,
  type SaleOperationContext
} from "@/lib/document-process-rules";
import { getVariableLabel } from "@/lib/document-template-studio-shared";
import { fmtDate } from "@/lib/format";
import { MISSING_VARIABLE_GUIDANCE, findMissingTemplateVariables } from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { reviewSaleDocumentAction, updateSaleOperationContextAction, uploadSaleDocumentAction } from "./documents-actions";

interface SaleDocument {
  id: string;
  name: string;
  mime: string | null;
  size: number | null;
  created_at: string;
  sale_document_code: string | null;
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

const NEXT_STAGE_BY_STATUS: Record<string, DocumentStage | null> = {
  draft: "before_confirm",
  confirmed: "before_invoice",
  invoiced: "before_delivery",
  delivered: "post_delivery"
};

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
        <div className="rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 border border-amber-200">
          Completa en el ERP antes de emitir:{" "}
          {missingProtected.map((k) => `${getVariableLabel(k)} (${MISSING_VARIABLE_GUIDANCE[k] ?? "Registro ERP"})`).join(" · ")}
        </div>
      ) : null}

      {isStale ? (
        <div className="flex items-center gap-2 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 border border-amber-200">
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
          <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700">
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
  catalogDocs,
  initialContext,
  knownVariables,
  fingerprintData,
  templateRequiredVars
}: {
  orderId: string;
  orderStatus: string;
  canEdit: boolean;
  documents: SaleDocument[];
  artifacts: SaleArtifact[];
  complianceRows: ComplianceRow[];
  catalogDocs: GlobalDocumentDefinition[];
  initialContext: SaleOperationContext;
  knownVariables: Record<string, string>;
  fingerprintData: DocumentFingerprintData;
  templateRequiredVars: Record<string, string[]>;
}) {
  const [state, action, pending] = useActionState(uploadSaleDocumentAction, {});
  const [ctxState, ctxAction, ctxPending] = useActionState(updateSaleOperationContextAction, {});
  const [ctx, setCtx] = useState<SaleOperationContext>(initialContext);
  const [selectedCode, setSelectedCode] = useState("");
  const [, startTransition] = useTransition();

  const applicableDocs = resolveApplicableDocuments(ctx, catalogDocs);
  const applicableEvidences = resolveApplicableEvidences(ctx);
  const activeStage = NEXT_STAGE_BY_STATUS[orderStatus] ?? null;

  const missingForActiveStage = activeStage
    ? applicableDocs.filter((doc) => {
        if (doc.stage !== activeStage) return false;
        const compliance = complianceRows.find((c) => c.document_code === doc.code);
        const attachedDocs = documents.filter((d) => d.sale_document_code === doc.code);
        const latestArtifact = artifacts.find((a) => a.documentCode === doc.code) ?? null;
        const stale = latestArtifact ? isDocumentArtifactStale(doc.code, latestArtifact.snapshot, fingerprintData) : false;
        const status = resolveComplianceStatus(doc, compliance, latestArtifact, attachedDocs, stale);
        return !(status === "accepted" || (status === "generated" && !doc.requiresSignature));
      })
    : [];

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
            {missingForActiveStage.length === 0 ? (
              <span className="text-emerald-700 font-medium">
                Etapa actual ({STAGE_LABELS[activeStage]}): todos los documentos requeridos cumplen generación, firma y revisión.
              </span>
            ) : (
              <span className="text-amber-800">
                Faltan <strong>{missingForActiveStage.length}</strong> requisito(s) por completar/aprobar en{" "}
                <strong>{STAGE_LABELS[activeStage]}</strong>:{" "}
                {missingForActiveStage.map((d) => d.name).join(", ")}.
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
                    ? isDocumentArtifactStale(doc.code, latestArtifact.snapshot, fingerprintData)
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
            Evidencias externas requeridas en el expediente
          </p>
          <ul className="grid gap-1.5 text-xs sm:grid-cols-2">
            {applicableEvidences.map((ev) => {
              const evDocs = documents.filter((d) => d.sale_document_code === ev.code && d.review_status !== "superseded");
              const accepted = evDocs.some((d) => d.review_status === "accepted");
              return (
                <li key={ev.code} className="flex items-center justify-between gap-2 rounded border px-2 py-1">
                  <span className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-full ${accepted ? "bg-emerald-500" : "bg-blue-500"}`} />
                    <span>{ev.name}</span>
                  </span>
                  <Badge variant={accepted ? "default" : "outline"} className="text-[10px]">
                    {accepted ? "Aceptada" : evDocs.length > 0 ? "Pendiente revisión" : "Pendiente"}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}

      {/* Formulario para adjuntar copia firmada o evidencia externa */}
      {canEdit ? (
        <form action={action} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[1fr_auto]">
          <input type="hidden" name="order_id" value={orderId} />
          <div className="space-y-1.5">
            <Label htmlFor="sale-document-code" className="text-xs">Adjuntar documento firmado o evidencia externa</Label>
            <Select name="sale_document_code" value={selectedCode} onValueChange={setSelectedCode} required>
              <SelectTrigger id="sale-document-code"><SelectValue placeholder="Selecciona un documento o evidencia" /></SelectTrigger>
              <SelectContent>
                {Object.entries(SALE_DOCUMENT_LABELS)
                  .filter(([code]) => code !== "contrato_venta_blanco")
                  .map(([code, label]) => (
                    <SelectItem key={code} value={code}>{label}</SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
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

      {documents.length > 0 ? (
        <ul className="space-y-2 text-sm">
          {documents.map((document) => (
            <li key={document.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
              <div className="min-w-0">
                <a className="font-medium underline-offset-4 hover:underline" href={`/api/documents/${document.id}`} target="_blank" rel="noreferrer">
                  {document.name}
                </a>
                <p className="text-xs text-muted-foreground">
                  {document.sale_document_code ? `${SALE_DOCUMENT_LABELS[document.sale_document_code] ?? document.sale_document_code} · ` : ""}
                  {fmtDate(document.created_at)}{document.size ? ` · ${Math.max(1, Math.round(document.size / 1024))} KB` : ""}
                </p>
              </div>
              <Badge variant="outline" className="text-[10px]">
                {document.review_status === "accepted"
                  ? "Aceptado"
                  : document.review_status === "rejected"
                    ? "Rechazado"
                    : document.review_status === "superseded"
                      ? "Sustituido"
                      : "Pendiente revisión"}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay archivos adjuntos vinculados a esta orden.</p>
      )}
    </div>
  );
}
