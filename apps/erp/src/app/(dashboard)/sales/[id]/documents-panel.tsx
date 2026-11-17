"use client";

import { useActionState, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Download, FilePlus2, FileText, RefreshCw, Upload } from "lucide-react";
import { Badge, Button, Checkbox, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import {
  FULFILLMENT_LABELS,
  PROCESS_LABELS,
  STAGE_LABELS,
  isArtifactStale,
  resolveApplicableDocuments,
  resolveApplicableEvidences,
  type DocumentStage,
  type GlobalDocumentDefinition,
  type PaymentMode,
  type SaleOperationContext,
  type TradeInMode
} from "@/lib/document-process-rules";
import { getVariableLabel } from "@/lib/document-template-studio-shared";
import { fmtDate } from "@/lib/format";
import { findMissingTemplateVariables } from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { uploadSaleDocumentAction } from "./documents-actions";

interface SaleDocument {
  id: string;
  name: string;
  mime: string | null;
  size: number | null;
  created_at: string;
  sale_document_code: string | null;
}

interface SaleArtifact {
  id: string;
  documentCode: string;
  versionNo: number;
  generatedAt: string;
  snapshot: Record<string, unknown>;
}

const STAGES: DocumentStage[] = ["before_confirm", "before_invoice", "before_delivery", "post_delivery"];

const NEXT_STAGE_BY_STATUS: Record<string, DocumentStage | null> = {
  draft: "before_confirm",
  confirmed: "before_invoice",
  invoiced: "before_delivery",
  delivered: "post_delivery"
};

function DocumentRow({
  doc,
  orderId,
  attachedDocs,
  latestArtifact,
  isStale,
  requiredVars,
  knownVariables
}: {
  doc: GlobalDocumentDefinition;
  orderId: string;
  attachedDocs: SaleDocument[];
  latestArtifact: SaleArtifact | null;
  isStale: boolean;
  requiredVars: string[];
  knownVariables: Record<string, string>;
}) {
  const missingVars = doc.fulfillmentMode === "generable" ? findMissingTemplateVariables(requiredVars, knownVariables) : [];
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [showMissingForm, setShowMissingForm] = useState(false);

  const unresolvedAfterExtras = missingVars.filter((k) => !extras[k]?.trim());
  const isCompleted = attachedDocs.length > 0;

  function buildPdfHref(generate: boolean): string {
    const params = new URLSearchParams();
    if (generate) params.set("generate", "1");
    for (const [k, v] of Object.entries(extras)) {
      if (v.trim()) params.set(`var_${k}`, v.trim());
    }
    const qs = params.toString();
    return `/api/sales/${orderId}/documents/${doc.code}/pdf${qs ? `?${qs}` : ""}`;
  }

  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {isCompleted ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <Clock className="h-4 w-4 shrink-0 text-amber-600" />
            )}
            <span className="font-medium text-sm">{doc.name}</span>
            <Badge variant="outline" className="text-[10px]">
              {PROCESS_LABELS[doc.processCode]}
            </Badge>
            <Badge variant={doc.fulfillmentMode === "pending_content" ? "outline" : "secondary"} className="text-[10px]">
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
              <a href={buildPdfHref(false)} target="_blank" rel="noreferrer">
                <Download className="mr-1 h-3.5 w-3.5" />
                PDF v{latestArtifact.versionNo}
              </a>
            </Button>
          ) : null}

          {doc.fulfillmentMode === "generable" ? (
            unresolvedAfterExtras.length > 0 ? (
              <Button
                type="button"
                size="sm"
                variant={showMissingForm ? "default" : "outline"}
                className="h-7 px-2 text-xs"
                onClick={() => setShowMissingForm((prev) => !prev)}
              >
                <FilePlus2 className="mr-1 h-3.5 w-3.5" />
                Completar ({unresolvedAfterExtras.length}) y generar
              </Button>
            ) : (
              <Button asChild size="sm" variant={isStale ? "default" : "outline"} className="h-7 px-2 text-xs">
                <a href={buildPdfHref(true)} target="_blank" rel="noreferrer">
                  {isStale ? <RefreshCw className="mr-1 h-3.5 w-3.5" /> : <FileText className="mr-1 h-3.5 w-3.5" />}
                  {latestArtifact ? (isStale ? "Regenerar PDF" : "Nueva versión") : "Generar PDF"}
                </a>
              </Button>
            )
          ) : null}
        </div>
      </div>

      {isStale ? (
        <div className="flex items-center gap-2 rounded bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 border border-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>La operación cambió después de emitir v{latestArtifact?.versionNo}. Regenera el documento conservando la versión histórica.</span>
        </div>
      ) : null}

      {showMissingForm && missingVars.length > 0 ? (
        <div className="rounded-md bg-muted/40 p-2.5 space-y-2 border">
          <p className="text-xs font-medium">
            Completa únicamente los datos faltantes para emitir <strong>{doc.name}</strong>:
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {missingVars.map((key) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`missing-${doc.code}-${key}`} className="text-xs">
                  {getVariableLabel(key)}
                </Label>
                <Input
                  id={`missing-${doc.code}-${key}`}
                  value={extras[key] ?? ""}
                  onChange={(e) => setExtras((prev) => ({ ...prev, [key]: e.target.value }))}
                  placeholder={`Ingresa ${getVariableLabel(key).toLowerCase()}`}
                  className="h-8 text-xs"
                />
              </div>
            ))}
          </div>
          {unresolvedAfterExtras.length === 0 ? (
            <Button asChild size="sm" className="h-7 px-3 text-xs">
              <a href={buildPdfHref(true)} target="_blank" rel="noreferrer">
                Generar PDF sin variables pendientes
              </a>
            </Button>
          ) : (
            <p className="text-[11px] text-muted-foreground">
              Completa los {unresolvedAfterExtras.length} campo(s) restantes para habilitar la emisión.
            </p>
          )}
        </div>
      ) : null}

      {attachedDocs.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 pt-1">
          <span className="font-medium">Adjuntos en expediente:</span>
          {attachedDocs.map((d) => (
            <a key={d.id} href={`/api/documents/${d.id}`} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {d.name}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function SaleDocumentsPanel({
  orderId,
  orderStatus,
  documents,
  artifacts,
  initialContext,
  knownVariables,
  currentFingerprint,
  templateRequiredVars
}: {
  orderId: string;
  orderStatus: string;
  documents: SaleDocument[];
  artifacts: SaleArtifact[];
  initialContext: SaleOperationContext;
  knownVariables: Record<string, string>;
  currentFingerprint: string;
  templateRequiredVars: Record<string, string[]>;
}) {
  const [state, action, pending] = useActionState(uploadSaleDocumentAction, {});
  const [ctx, setCtx] = useState<SaleOperationContext>(initialContext);
  const [selectedCode, setSelectedCode] = useState("");

  const applicableDocs = resolveApplicableDocuments(ctx);
  const applicableEvidences = resolveApplicableEvidences(ctx);
  const activeStage = NEXT_STAGE_BY_STATUS[orderStatus] ?? null;

  const missingForActiveStage = activeStage
    ? applicableDocs.filter(
        (doc) => doc.stage === activeStage && !documents.some((d) => d.sale_document_code === doc.code)
      )
    : [];

  return (
    <div className="space-y-5">
      {/* Contexto operativo combinado (dimensiones independientes) */}
      <div className="rounded-lg border bg-muted/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="font-medium text-sm">Reglas del expediente por proceso y modalidades combinadas</p>
            <p className="text-xs text-muted-foreground">
              Procedencia del vehículo: <strong>{ctx.vehicleSource}</strong> · Flujo:{" "}
              <strong>{ctx.process === "recovery" ? "Recuperación por incumplimiento" : "Venta normal"}</strong>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={ctx.process === "sale" ? "default" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setCtx((prev) => ({ ...prev, process: "sale" }))}
            >
              Flujo venta
            </Button>
            <Button
              type="button"
              size="sm"
              variant={ctx.process === "recovery" ? "destructive" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setCtx((prev) => ({ ...prev, process: "recovery" }))}
            >
              Flujo recuperación
            </Button>
          </div>
        </div>

        {ctx.process === "sale" ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label htmlFor="ctx-payment-mode" className="text-xs">Forma de pago principal</Label>
              <Select
                value={ctx.paymentMode}
                onValueChange={(value) => setCtx((prev) => ({ ...prev, paymentMode: value as PaymentMode }))}
              >
                <SelectTrigger id="ctx-payment-mode" className="h-8 w-52 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Contado</SelectItem>
                  <SelectItem value="bank">Financiamiento bancario</SelectItem>
                  <SelectItem value="internal_financing">Financiamiento interno</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ctx-tradein-mode" className="text-xs">Vehículo recibido en parte de pago</Label>
              <Select
                value={ctx.tradeInMode}
                onValueChange={(value) => setCtx((prev) => ({ ...prev, tradeInMode: value as TradeInMode }))}
              >
                <SelectTrigger id="ctx-tradein-mode" className="h-8 w-56 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sin vehículo recibido</SelectItem>
                  <SelectItem value="agreed_value">Permuta por valor acordado</SelectItem>
                  <SelectItem value="consignment_for_initial">Consignación para aplicar al inicial</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <label className="flex items-center gap-1.5 text-xs">
              <Checkbox
                checked={ctx.hasInternalAdditional}
                onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasInternalAdditional: Boolean(v) }))}
              />
              Completivo interno
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <Checkbox
                checked={Boolean(ctx.hasDiscount)}
                onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasDiscount: Boolean(v) }))}
              />
              Descuento
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <Checkbox
                checked={Boolean(ctx.hasDeposits)}
                onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasDeposits: Boolean(v) }))}
              />
              Depósitos
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <Checkbox
                checked={Boolean(ctx.hasBankCheckOrCommission)}
                onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasBankCheckOrCommission: Boolean(v) }))}
              />
              Cheque / comisión banco
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <Checkbox
                checked={Boolean(ctx.hasPendingRegistration)}
                onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasPendingRegistration: Boolean(v) }))}
              />
              Matrícula / traspaso
            </label>
            {ctx.tradeInMode !== "none" ? (
              <label className="flex items-center gap-1.5 text-xs">
                <Checkbox
                  checked={Boolean(ctx.hasTradeInLoanPayoff)}
                  onCheckedChange={(v) => setCtx((prev) => ({ ...prev, hasTradeInLoanPayoff: Boolean(v) }))}
                />
                Saldo préstamo recibido
              </label>
            ) : null}
          </div>
        ) : null}

        {activeStage && ctx.process === "sale" ? (
          <div className="rounded border bg-background px-3 py-2 text-xs">
            {missingForActiveStage.length === 0 ? (
              <span className="text-emerald-700 font-medium">
                Etapa actual ({STAGE_LABELS[activeStage]}): todos los documentos requeridos cuentan con respaldo adjunto.
              </span>
            ) : (
              <span className="text-amber-800">
                Faltan <strong>{missingForActiveStage.length}</strong> documento(s) para completar{" "}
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
                  const stale = latestArtifact ? isArtifactStale(latestArtifact.snapshot, currentFingerprint) : false;
                  return (
                    <DocumentRow
                      key={doc.code}
                      doc={doc}
                      orderId={orderId}
                      attachedDocs={attachedDocs}
                      latestArtifact={latestArtifact}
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
          <ul className="grid gap-1 text-xs sm:grid-cols-2">
            {applicableEvidences.map((ev) => (
              <li key={ev.code} className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                <span>{ev.name}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Formulario para adjuntar copia firmada o evidencia externa */}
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
          <Input id="sale-document-title" name="title" placeholder="Contrato firmado" />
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
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Aún no hay archivos adjuntos vinculados a esta orden.</p>
      )}
    </div>
  );
}
