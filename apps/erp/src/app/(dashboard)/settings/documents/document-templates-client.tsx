"use client";

import Link from "next/link";
import { useState } from "react";
import { Archive, CheckCircle2, Eye, FileEdit, FolderUp, Globe2, Plus, RotateCcw, Search } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import {
  FAMILY_LABELS,
  FULFILLMENT_LABELS,
  GLOBAL_DOCUMENT_CATALOG,
  PROCESS_LABELS,
  type FulfillmentMode,
  type OperationalProcess,
  type TemplateFamily
} from "@/lib/document-process-rules";
import {
  PHASE_LABELS,
  TEMPLATE_ASSIGNMENT_OPTIONS,
  extractTemplateVariables,
  formatModalityLabel,
  formatPhaseLabel,
  getVariableLabel
} from "@/lib/document-template-studio-shared";
import { useToastAction } from "@/lib/use-toast-action";
import {
  approveDocumentTemplateVersionAction,
  createDocumentTemplateAction,
  loadGlobalTemplateCatalogAction,
  retireDealerTemplateOverrideAction,
  retireGlobalTemplateVersionAction,
  updateDocumentTemplateAssignmentAction,
  uploadDocumentTemplateVersionAction
} from "./actions";

interface TemplateVersion {
  id: string;
  versionNo: number;
  status: string;
  fileName: string;
  sha256: string;
  effectiveFrom: string | null;
  custodian: string | null;
  modality: string | null;
  requiredPhase: string | null;
  signers: string[];
  annexes: string[];
  approvalEvidence: string | null;
  requiredVariables: string[];
}

interface Template {
  id: string;
  scope: "global" | "dealer";
  code: string;
  name: string;
  documentType: string;
  family: string;
  parentCode: string | null;
  variantCode: string | null;
  processCode: string;
  fulfillmentMode: FulfillmentMode;
  status: string;
  versions: TemplateVersion[];
}

const FAMILIES = Object.keys(FAMILY_LABELS) as TemplateFamily[];

function TemplateCard({
  template,
  isSuperadmin,
  dealerOverride
}: {
  template: Template;
  isSuperadmin: boolean;
  dealerOverride?: Template | null;
}) {
  const upload = useToastAction(uploadDocumentTemplateVersionAction);
  const approve = useToastAction(approveDocumentTemplateVersionAction);
  const retireGlobal = useToastAction(retireGlobalTemplateVersionAction);
  const revertToGlobal = useToastAction(retireDealerTemplateOverrideAction);
  const assign = useToastAction(updateDocumentTemplateAssignmentAction);
  const [detectedUploadVars, setDetectedUploadVars] = useState("");
  const [assignCode, setAssignCode] = useState(template.code);
  const [assignName, setAssignName] = useState(template.name);
  const [assignType, setAssignType] = useState(template.documentType);

  const canManage = template.scope !== "global" || isSuperadmin;
  const today = new Date().toISOString().slice(0, 10);
  const assignedOption = TEMPLATE_ASSIGNMENT_OPTIONS.find((item) => item.code === template.code);
  const currentApproved = template.versions.find((v) => v.status === "approved");
  const latestDraft = template.versions.find((v) => v.status === "draft");
  const primaryVersion = currentApproved ?? latestDraft ?? template.versions[0] ?? null;

  const familyLabel = FAMILY_LABELS[template.family as TemplateFamily] ?? template.family;
  const processLabel = PROCESS_LABELS[template.processCode as OperationalProcess] ?? template.processCode;
  const fulfillmentLabel = FULFILLMENT_LABELS[template.fulfillmentMode] ?? template.fulfillmentMode;

  async function handleFileSelect(file: File | undefined) {
    if (!file) return;
    if (file.type === "text/plain" || file.type === "text/markdown" || /\.(md|txt)$/i.test(file.name)) {
      const text = await file.text();
      const vars = extractTemplateVariables(text);
      if (vars.length > 0) setDetectedUploadVars(vars.join(", "));
    }
  }

  const dealerDraft = dealerOverride?.versions.find((v) => v.status === "draft") ?? null;
  const dealerApproved = dealerOverride?.versions.find((v) => v.status === "approved") ?? null;

  return (
    <Card className="flex flex-col justify-between">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={template.scope === "global" ? "secondary" : "outline"} className="text-[11px]">
                {template.scope === "global" ? (
                  <span className="inline-flex items-center gap-1">
                    <Globe2 className="h-3 w-3" />
                    Global
                  </span>
                ) : (
                  "Local"
                )}
              </Badge>
              {dealerOverride ? (
                <Badge variant="default" className="text-[11px]">
                  {dealerOverride.status === "active"
                    ? `Personalizada (v${dealerApproved?.versionNo ?? 1} activa)`
                    : "Personalizada (borrador)"}
                </Badge>
              ) : null}
              <Badge variant="outline" className="text-[11px]">{familyLabel}</Badge>
              {template.variantCode ? (
                <Badge variant="outline" className="text-[11px]">Variante: {template.variantCode}</Badge>
              ) : null}
            </div>
            <CardTitle className="text-base leading-snug pt-1">{template.name}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Proceso: <strong className="font-medium text-foreground">{processLabel}</strong> · {fulfillmentLabel}
            </p>
          </div>
          <Badge variant={template.fulfillmentMode === "pending_content" ? "outline" : template.status === "active" ? "default" : "outline"}>
            {template.fulfillmentMode === "pending_content"
              ? "Pendiente formato"
              : template.status === "active"
                ? "Lista para usar"
                : "En borrador"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {template.fulfillmentMode === "pending_content" ? (
          <p className="rounded-lg border border-dashed border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-200">
            Pendiente de formato fuente oficial. No se genera formato inventado; se adjunta el documento firmado en el expediente.
          </p>
        ) : primaryVersion ? (
          <div className="rounded-lg bg-muted/40 p-3 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-foreground">
                Versión actual: v{primaryVersion.versionNo} ({primaryVersion.status === "approved" ? "Aprobada" : "Borrador"})
              </span>
              {primaryVersion.effectiveFrom ? (
                <span className="text-muted-foreground">Vigente desde {primaryVersion.effectiveFrom}</span>
              ) : null}
            </div>
            <p className="text-muted-foreground">
              Etapa: <strong className="font-medium text-foreground">{formatPhaseLabel(primaryVersion.requiredPhase)}</strong> ·{" "}
              Aplica: <strong className="font-medium text-foreground">{formatModalityLabel(primaryVersion.modality)}</strong>
            </p>
            {primaryVersion.requiredVariables.length > 0 ? (
              <div className="flex flex-wrap gap-1 pt-1">
                {primaryVersion.requiredVariables.slice(0, 6).map((v) => (
                  <span
                    key={v}
                    className="rounded border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 text-[11px] font-medium text-blue-900 dark:text-blue-200"
                  >
                    {getVariableLabel(v)}
                  </span>
                ))}
                {primaryVersion.requiredVariables.length > 6 ? (
                  <span className="px-1 py-0.5 text-[11px] text-muted-foreground">
                    +{primaryVersion.requiredVariables.length - 6} más
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
            Esta plantilla aún no tiene versión aprobada.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {template.scope === "global" && template.fulfillmentMode === "generable" ? (
            dealerOverride ? (
              <>
                <Button asChild size="sm" className="flex-1 sm:flex-none">
                  <Link href={`/settings/documents/${dealerOverride.id}/edit`}>
                    <FileEdit className="mr-1.5 h-4 w-4" />
                    Editar documento
                  </Link>
                </Button>
                {dealerDraft ? (
                  <form action={approve.submit} className="inline-flex items-center gap-1.5">
                    <input type="hidden" name="version_id" value={dealerDraft.id} />
                    <input type="hidden" name="effective_from" value={today} />
                    <Button type="submit" size="sm" variant="outline" disabled={approve.pending}>
                      <CheckCircle2 className="mr-1.5 h-4 w-4" />
                      Aprobar v{dealerDraft.versionNo}
                    </Button>
                  </form>
                ) : null}
                <form action={revertToGlobal.submit} className="inline-flex items-center">
                  <input type="hidden" name="template_id" value={dealerOverride.id} />
                  <Button type="submit" size="sm" variant="ghost" disabled={revertToGlobal.pending} title="Volver a usar la plantilla global del sistema">
                    <RotateCcw className="mr-1.5 h-4 w-4" />
                    Usar global
                  </Button>
                </form>
              </>
            ) : (
              <Button asChild size="sm" className="flex-1 sm:flex-none">
                <Link href={`/settings/documents/${template.id}/edit`}>
                  <FileEdit className="mr-1.5 h-4 w-4" />
                  Editar documento
                </Link>
              </Button>
            )
          ) : (
            <Button asChild size="sm" variant={canManage ? "default" : "outline"} className="flex-1 sm:flex-none">
              <Link href={`/settings/documents/${template.id}/edit`}>
                {canManage ? <FileEdit className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />}
                {canManage ? "Editar documento" : "Ver documento"}
              </Link>
            </Button>
          )}

          {canManage && latestDraft ? (
            <form action={approve.submit} className="inline-flex items-center gap-1.5">
              <input type="hidden" name="version_id" value={latestDraft.id} />
              <input type="hidden" name="effective_from" value={today} />
              <Button type="submit" size="sm" variant="outline" disabled={approve.pending}>
                <CheckCircle2 className="mr-1.5 h-4 w-4" />
                Aprobar v{latestDraft.versionNo}
              </Button>
            </form>
          ) : null}

          {isSuperadmin && template.scope === "global" && currentApproved ? (
            <form action={retireGlobal.submit} className="inline-flex items-center gap-1.5">
              <input type="hidden" name="version_id" value={currentApproved.id} />
              <Button type="submit" size="sm" variant="ghost" disabled={retireGlobal.pending}>
                <Archive className="mr-1.5 h-4 w-4" />
                Retirar v{currentApproved.versionNo}
              </Button>
            </form>
          ) : null}
        </div>

        {canManage || template.versions.length > 0 ? (
          <details className="group rounded-lg border bg-background px-3 py-2 text-xs">
            <summary className="cursor-pointer list-none font-medium text-muted-foreground hover:text-foreground flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <FolderUp className="h-3.5 w-3.5" />
                {canManage ? "Subir archivo o ver historial" : "Historial de versiones"} ({template.versions.length})
              </span>
              <span className="text-[11px] group-open:rotate-180 transition-transform">▼</span>
            </summary>

            <div className="mt-3 space-y-4 border-t pt-3">
              {canManage && template.status === "draft" ? (
                <form action={assign.submit} className="space-y-2 rounded-md bg-muted/30 p-2.5">
                  <input type="hidden" name="template_id" value={template.id} />
                  <input type="hidden" name="code" value={assignCode} />
                  <input type="hidden" name="document_type" value={assignType} />
                  <Label htmlFor={`assign-select-${template.id}`} className="text-xs">Documento y proceso asignado</Label>
                  <div className="flex flex-wrap gap-2">
                    <select
                      id={`assign-select-${template.id}`}
                      value={TEMPLATE_ASSIGNMENT_OPTIONS.some((o) => o.code === assignCode) ? assignCode : "__custom__"}
                      onChange={(e) => {
                        const opt = TEMPLATE_ASSIGNMENT_OPTIONS.find((item) => item.code === e.target.value);
                        if (opt) {
                          setAssignCode(opt.code);
                          setAssignName(opt.label);
                          setAssignType(opt.documentType);
                        }
                      }}
                      className="flex h-8 flex-1 rounded-md border bg-background px-2 text-xs"
                    >
                      {TEMPLATE_ASSIGNMENT_OPTIONS.map((opt) => (
                        <option key={opt.code} value={opt.code}>{opt.label}</option>
                      ))}
                    </select>
                    <Input
                      name="name"
                      value={assignName}
                      onChange={(e) => setAssignName(e.target.value)}
                      className="h-8 flex-1 text-xs"
                      placeholder="Nombre visible"
                      required
                    />
                    <Button type="submit" size="sm" variant="outline" disabled={assign.pending}>
                      Guardar
                    </Button>
                  </div>
                </form>
              ) : null}

              {canManage ? (
                <form action={upload.submit} className="space-y-2.5 rounded-md border p-2.5">
                  <input type="hidden" name="template_id" value={template.id} />
                  <input type="hidden" name="variables" value={detectedUploadVars} />
                  <p className="font-medium text-foreground">Subir archivo (.docx, .pdf, .md, .txt)</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1">
                      <Label htmlFor={`template-file-${template.id}`} className="text-xs">Archivo</Label>
                      <Input
                        id={`template-file-${template.id}`}
                        name="file"
                        type="file"
                        onChange={(e) => void handleFileSelect(e.target.files?.[0])}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor={`template-phase-${template.id}`} className="text-xs">Etapa requerida</Label>
                      <select
                        id={`template-phase-${template.id}`}
                        name="required_phase"
                        defaultValue={assignedOption?.defaultPhase ?? "before_invoice"}
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-xs"
                      >
                        {Object.entries(PHASE_LABELS).map(([key, label]) => (
                          <option key={key} value={key}>{label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <input type="hidden" name="modality" value={assignedOption?.defaultModality ?? "all"} />
                  <input type="hidden" name="custodian" value="Administración / Ventas" />
                  <input type="hidden" name="signers" value="Comprador, Vendedor" />
                  <input type="hidden" name="change_note" value="Archivo subido manualmente" />
                  <Button type="submit" size="sm" variant="outline" disabled={upload.pending}>
                    Subir borrador
                  </Button>
                </form>
              ) : null}

              {template.versions.length > 0 ? (
                <div className="space-y-1.5">
                  <p className="font-medium text-foreground">Historial de versiones</p>
                  <ul className="space-y-1.5">
                    {template.versions.map((version) => (
                      <li key={version.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                        <div>
                          <span className="font-medium">v{version.versionNo}</span> · {version.fileName}{" "}
                          <span className="text-muted-foreground">
                            ({version.status === "approved" ? "Aprobada" : version.status === "retired" ? "Anterior" : "Borrador"})
                          </span>
                        </div>
                        {/\.(md|txt|docx)$/i.test(version.fileName) ? (
                          <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                            <Link href={`/settings/documents/${template.id}/edit?versionId=${version.id}`}>
                              {canManage ? "Abrir en editor" : "Ver"}
                            </Link>
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </details>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function DocumentTemplatesClient({ templates, isSuperadmin }: { templates: Template[]; isSuperadmin: boolean }) {
  const create = useToastAction(createDocumentTemplateAction);
  const loadCatalog = useToastAction(loadGlobalTemplateCatalogAction);
  const [search, setSearch] = useState("");
  const [familyFilter, setFamilyFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "draft" | "pending_content" | "customized">("all");
  const [showNewForm, setShowNewForm] = useState(false);

  const [selectedPreset, setSelectedPreset] = useState(TEMPLATE_ASSIGNMENT_OPTIONS[0]?.code ?? "contrato_venta_vehiculo");
  const preset = TEMPLATE_ASSIGNMENT_OPTIONS.find((item) => item.code === selectedPreset);
  const [code, setCode] = useState(preset?.code ?? "");
  const [name, setName] = useState(preset?.label ?? "");
  const [family, setFamily] = useState<string>(preset?.family ?? "contratos");
  const [processCode, setProcessCode] = useState<string>(preset?.processCode ?? "formalizacion_venta");
  const [variantCode, setVariantCode] = useState("");

  const globalCodes = new Set(templates.filter((t) => t.scope === "global").map((t) => t.code));
  // Plantillas del catálogo base que faltan: sin registrar, o generables sin versión aprobada.
  const globalByCode = new Map(templates.filter((t) => t.scope === "global").map((t) => [t.code, t]));
  const missingBaseCount = GLOBAL_DOCUMENT_CATALOG.filter((def) => {
    const tpl = globalByCode.get(def.code);
    if (!tpl) return true;
    return def.fulfillmentMode === "generable" && Boolean(def.fileName) && !tpl.versions.some((v) => v.status === "approved");
  }).length;
  const dealerOverrideByCode = new Map<string, Template>();
  for (const tpl of templates) {
    if (tpl.scope === "dealer" && tpl.status !== "retired") {
      dealerOverrideByCode.set(tpl.code, tpl);
    }
  }

  // Show global templates (merged with their active/draft dealer override badge & actions)
  // plus any dealer-only custom templates whose code is not in the global catalog.
  const visibleTemplates = templates.filter(
    (tpl) => tpl.scope === "global" || (tpl.scope === "dealer" && tpl.status !== "retired" && !globalCodes.has(tpl.code))
  );

  const activeCount = visibleTemplates.filter((t) => t.status === "active" && t.fulfillmentMode !== "pending_content").length;
  const draftCount = visibleTemplates.filter((t) => t.status !== "active" && t.fulfillmentMode !== "pending_content").length;
  const pendingContentCount = visibleTemplates.filter((t) => t.fulfillmentMode === "pending_content").length;
  const customizedCount = dealerOverrideByCode.size;

  const filtered = visibleTemplates.filter((tpl) => {
    if (familyFilter !== "all" && tpl.family !== familyFilter) return false;
    if (statusFilter === "customized" && !dealerOverrideByCode.has(tpl.code)) return false;
    if (statusFilter === "active" && (tpl.status !== "active" || tpl.fulfillmentMode === "pending_content")) return false;
    if (statusFilter === "draft" && (tpl.status === "active" || tpl.fulfillmentMode === "pending_content")) return false;
    if (statusFilter === "pending_content" && tpl.fulfillmentMode !== "pending_content") return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      tpl.name.toLowerCase().includes(q) ||
      tpl.code.toLowerCase().includes(q) ||
      (FAMILY_LABELS[tpl.family as TemplateFamily] ?? "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {isSuperadmin && missingBaseCount > 0 ? (
        <Card className="border-amber-500/40 bg-amber-500/10">
          <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1 text-sm">
              <p className="font-medium">
                {globalCodes.size === 0
                  ? "El catálogo global está vacío."
                  : `Al catálogo global le faltan plantillas por cargar o aprobar (${missingBaseCount} de ${GLOBAL_DOCUMENT_CATALOG.length}).`}
              </p>
              <p className="text-xs text-muted-foreground">
                Al cargarlo se registran las {GLOBAL_DOCUMENT_CATALOG.length} plantillas maestras del sistema y se aprueban sus versiones
                iniciales a tu nombre, con vigencia desde hoy. Las que ya tengan una versión aprobada o un borrador tuyo pendiente no se tocan, y puedes repetirlo sin duplicar nada.
              </p>
            </div>
            <form action={loadCatalog.submit}>
              <Button type="submit" disabled={loadCatalog.pending}>
                <FolderUp className="mr-1.5 h-4 w-4" />
                {loadCatalog.pending ? "Cargando…" : "Cargar catálogo base"}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {!isSuperadmin && globalCodes.size === 0 ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
          <strong>El catálogo global todavía no está cargado.</strong> Pídele al SuperAdmin que abra esta pantalla y use <strong>Cargar catálogo base</strong>; después las plantillas aparecerán aquí listas para usar.
        </div>
      ) : null}

      {!isSuperadmin && globalCodes.size > 0 ? (
        <div className="rounded-lg border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-950 dark:text-blue-200">
          <strong>Catálogo global del sistema:</strong>{" "}
          {missingBaseCount > 0
            ? "las plantillas maestras con versión aprobada ya están listas para usar en tu concesionario; faltan algunas por cargar o aprobar (pídele al SuperAdmin que use «Cargar catálogo base»). "
            : "estas plantillas maestras ya están listas para usar en tu concesionario. "}
          Si necesitas adaptar el texto de algún contrato o carta, haz clic en <strong>Personalizar para mi dealer</strong> para crear y aprobar tu propia versión sin afectar a otros concesionarios.
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-56 max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar documento, familia o variante..."
              className="pl-8"
            />
          </div>
          <div className="flex flex-wrap gap-1">
            <Button type="button" size="sm" variant={statusFilter === "all" ? "default" : "outline"} onClick={() => setStatusFilter("all")}>
              Todas ({visibleTemplates.length})
            </Button>
            {customizedCount > 0 ? (
              <Button type="button" size="sm" variant={statusFilter === "customized" ? "default" : "outline"} onClick={() => setStatusFilter("customized")}>
                Personalizadas ({customizedCount})
              </Button>
            ) : null}
            <Button type="button" size="sm" variant={statusFilter === "active" ? "default" : "outline"} onClick={() => setStatusFilter("active")}>
              Listas ({activeCount})
            </Button>
            {draftCount > 0 ? (
              <Button type="button" size="sm" variant={statusFilter === "draft" ? "default" : "outline"} onClick={() => setStatusFilter("draft")}>
                Borradores ({draftCount})
              </Button>
            ) : null}
            {pendingContentCount > 0 ? (
              <Button type="button" size="sm" variant={statusFilter === "pending_content" ? "default" : "outline"} onClick={() => setStatusFilter("pending_content")}>
                Pendientes ({pendingContentCount})
              </Button>
            ) : null}
          </div>
        </div>

        {isSuperadmin ? (
          <Button type="button" onClick={() => setShowNewForm((prev) => !prev)}>
            <Plus className="mr-1.5 h-4 w-4" />
            {showNewForm ? "Cerrar" : "Nueva plantilla global"}
          </Button>
        ) : null}
      </div>

      {/* Filtro por las 10 familias funcionales */}
      <div className="flex flex-wrap gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={familyFilter === "all" ? "default" : "outline"}
          className="h-7 px-2.5 text-xs"
          onClick={() => setFamilyFilter("all")}
        >
          Todas las familias
        </Button>
        {FAMILIES.map((fam) => {
          const count = templates.filter((t) => t.family === fam).length;
          return (
            <Button
              key={fam}
              type="button"
              size="sm"
              variant={familyFilter === fam ? "default" : "outline"}
              className="h-7 px-2.5 text-xs"
              onClick={() => setFamilyFilter(fam)}
            >
              {FAMILY_LABELS[fam]} ({count})
            </Button>
          );
        })}
      </div>

      {showNewForm && isSuperadmin ? (
        <Card className="border-primary/40 bg-primary/5">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Registrar plantilla en el catálogo global</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={create.submit} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="scope" value="global" />
              <input type="hidden" name="code" value={code} />
              <input type="hidden" name="document_type" value={family} />

              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="template-preset">Documento del catálogo</Label>
                <select
                  id="template-preset"
                  value={selectedPreset}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedPreset(val);
                    const found = TEMPLATE_ASSIGNMENT_OPTIONS.find((item) => item.code === val);
                    if (found) {
                      setCode(found.code);
                      setName(found.label);
                      setFamily(found.family);
                      setProcessCode(found.processCode);
                    } else {
                      setCode("");
                      setName("");
                    }
                  }}
                  className="flex h-9 w-full rounded-md border bg-background px-3 text-sm"
                >
                  {TEMPLATE_ASSIGNMENT_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>{opt.label}</option>
                  ))}
                  <option value="__custom__">Nueva plantilla o variante personalizada...</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="template-family">Familia</Label>
                <select
                  id="template-family"
                  name="family"
                  value={family}
                  onChange={(e) => setFamily(e.target.value)}
                  className="flex h-9 w-full rounded-md border bg-background px-2 text-sm"
                >
                  {FAMILIES.map((fam) => (
                    <option key={fam} value={fam}>{FAMILY_LABELS[fam]}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="template-name">Nombre visible</Label>
                <Input
                  id="template-name"
                  name="name"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (selectedPreset === "__custom__") {
                      setCode(
                        e.target.value
                          .toLowerCase()
                          .normalize("NFD")
                          .replace(/[\u0300-\u036f]/g, "")
                          .replace(/[^a-z0-9]+/g, "_")
                          .replace(/^_|_$/g, "")
                      );
                    }
                  }}
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="template-process">Proceso operativo</Label>
                <select
                  id="template-process"
                  name="process_code"
                  value={processCode}
                  onChange={(e) => setProcessCode(e.target.value)}
                  className="flex h-9 w-full rounded-md border bg-background px-2 text-sm"
                >
                  {Object.entries(PROCESS_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="template-variant">Variante (opcional)</Label>
                <Input
                  id="template-variant"
                  name="variant_code"
                  value={variantCode}
                  onChange={(e) => setVariantCode(e.target.value)}
                  placeholder="ej. con_vehiculo, cobertura_extendida"
                />
              </div>

              <div className="flex items-end sm:col-span-3">
                <Button type="submit" disabled={create.pending}>
                  {create.pending ? "Creando..." : "Crear plantilla global"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {filtered.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            isSuperadmin={isSuperadmin}
            dealerOverride={template.scope === "global" ? dealerOverrideByCode.get(template.code) ?? null : null}
          />
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No se encontraron plantillas con ese filtro.
        </p>
      ) : null}
    </div>
  );
}
