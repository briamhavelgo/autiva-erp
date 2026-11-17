"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowLeft, Bold, Eye, FileEdit,
  Italic, List, ListOrdered, Minus, PenLine, Redo2, Save, Search, Settings2, Underline, Undo2
} from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import {
  MODALITY_LABELS,
  PHASE_LABELS,
  TEMPLATE_ASSIGNMENT_OPTIONS,
  TEMPLATE_VARIABLE_CATALOG,
  VARIABLE_CATEGORY_LABELS,
  detectUnparameterizedBlanks,
  editorHtmlToMarkdown,
  extractTemplateVariables,
  getVariableLabel,
  markdownToEditorHtml,
  renderTemplatePreviewHtml,
  type VariableCategory
} from "@/lib/document-template-studio-shared";
import { useToastAction } from "@/lib/use-toast-action";
import { saveDocumentTemplateDraftFromEditorAction } from "./actions";

export interface EditorTemplateVersionMeta {
  id: string;
  versionNo: number;
  status: string;
  fileName: string;
  custodian: string | null;
  modality: string | null;
  requiredPhase: string | null;
  signers: string[];
  annexes: string[];
}

export interface EditorTemplateInfo {
  id: string;
  code: string;
  name: string;
  documentType: string;
  status: string;
}

const CATEGORIES = Object.keys(VARIABLE_CATEGORY_LABELS) as VariableCategory[];

export function TemplateWordEditor({
  template,
  versions,
  selectedVersionId,
  initialContent,
  initialMeta,
  canEdit = true
}: {
  template: EditorTemplateInfo;
  versions: EditorTemplateVersionMeta[];
  selectedVersionId: string | null;
  initialContent: string;
  initialMeta: EditorTemplateVersionMeta | null;
  canEdit?: boolean;
}) {
  const saveEditor = useToastAction(saveDocumentTemplateDraftFromEditorAction);
  const [content, setContent] = useState(initialContent);
  const [previewMode, setPreviewMode] = useState(!canEdit);
  const [activeCategory, setActiveCategory] = useState<VariableCategory>("cliente");
  const [fieldSearch, setFieldSearch] = useState("");
  const [excludedVars, setExcludedVars] = useState<Set<string>>(new Set());
  const editorRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;

  const detectedVars = extractTemplateVariables(content);
  const unparameterizedCount = detectUnparameterizedBlanks(content);
  const selectedVars = detectedVars.filter((v) => !excludedVars.has(v));
  const assignment = TEMPLATE_ASSIGNMENT_OPTIONS.find((item) => item.code === template.code);

  useEffect(() => {
    if (!previewMode && editorRef.current) {
      editorRef.current.innerHTML = markdownToEditorHtml(contentRef.current);
    }
  }, [previewMode, initialContent]);

  function syncFromEditor() {
    if (!editorRef.current) return;
    setContent(editorHtmlToMarkdown(editorRef.current.innerHTML));
  }

  function runFormat(command: string, value?: string) {
    if (!editorRef.current) return;
    editorRef.current.focus();
    document.execCommand(command, false, value);
    syncFromEditor();
  }

  function createChipElement(key: string): HTMLSpanElement {
    const chip = document.createElement("span");
    chip.setAttribute("data-template-var", key);
    chip.setAttribute("contenteditable", "false");
    chip.setAttribute("title", `Dato automático: ${getVariableLabel(key)}`);
    chip.className =
      "mx-0.5 inline-flex select-none items-center rounded border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-800";
    chip.textContent = getVariableLabel(key);
    return chip;
  }

  function insertVariableAtCursor(key: string) {
    const el = editorRef.current;
    if (!el || previewMode) {
      setContent((prev) => `${prev}${prev.endsWith("\n") || prev === "" ? "" : " "}{{${key}}}`);
      return;
    }

    el.focus();
    const chip = createChipElement(key);
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0 && el.contains(selection.anchorNode)) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const spacer = document.createTextNode("\u00A0");
      range.insertNode(spacer);
      range.insertNode(chip);
      range.setStartAfter(spacer);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      el.appendChild(chip);
      el.appendChild(document.createTextNode("\u00A0"));
    }
    syncFromEditor();
  }

  function insertQuickBlock(kind: "signatures" | "date_place") {
    const snippetMd =
      kind === "date_place"
        ? "\n\nHecho y firmado en **{{city}}**, en fecha **{{issue_date}}**.\n"
        : "\n\n---\n\n**POR EL VENDEDOR:** {{dealer_legal_name}}\n\n**POR EL COMPRADOR:** {{customer_name}} ({{customer_document}})\n\n**NOTARIO PÚBLICO:** {{notary_name}}\n";
    const nextMd = `${contentRef.current.trim()}\n${snippetMd}`;
    setContent(nextMd);
    if (!previewMode && editorRef.current) {
      editorRef.current.innerHTML = markdownToEditorHtml(nextMd);
    }
  }

  function toggleVarRequired(key: string) {
    setExcludedVars((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  const catalogFiltered = fieldSearch.trim()
    ? TEMPLATE_VARIABLE_CATALOG.filter((item) => {
        const q = fieldSearch.toLowerCase();
        return item.label.toLowerCase().includes(q) || item.sampleValue.toLowerCase().includes(q);
      })
    : TEMPLATE_VARIABLE_CATALOG.filter((item) => item.category === activeCategory);

  return (
    <form
      action={saveEditor.submit}
      onSubmit={() => {
        if (!previewMode && editorRef.current) {
          setContent(editorHtmlToMarkdown(editorRef.current.innerHTML));
        }
      }}
      className="space-y-4"
    >
      <input type="hidden" name="template_id" value={template.id} />
      <input type="hidden" name="content" value={content} />
      <input type="hidden" name="variables" value={selectedVars.join(", ")} />

      {/* Barra superior fija y directa */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background/95 p-3 shadow-xs backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link href="/settings/documents">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Volver
            </Link>
          </Button>
          <div className="px-1">
            <p className="text-sm font-semibold leading-tight">{template.name}</p>
            <p className="text-[11px] text-muted-foreground">
              {assignment ? assignment.label : template.code} · {detectedVars.length} datos automáticos en el texto
            </p>
          </div>
          {versions.length > 1 ? (
            <div className="flex items-center gap-1 pl-2">
              <span className="text-xs text-muted-foreground">Versión:</span>
              {versions.slice(0, 4).map((ver) => (
                <Button
                  key={ver.id}
                  asChild
                  size="sm"
                  variant={ver.id === selectedVersionId ? "default" : "outline"}
                  className="h-7 px-2 text-xs"
                >
                  <Link href={`/settings/documents/${template.id}/edit?versionId=${ver.id}`}>
                    v{ver.versionNo}
                  </Link>
                </Button>
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <>
              <div className="inline-flex rounded-md border p-0.5">
                <Button
                  type="button"
                  size="sm"
                  variant={previewMode ? "ghost" : "default"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setPreviewMode(false)}
                >
                  <FileEdit className="mr-1.5 h-3.5 w-3.5" />
                  Editar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={previewMode ? "default" : "ghost"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    syncFromEditor();
                    setPreviewMode(true);
                  }}
                >
                  <Eye className="mr-1.5 h-3.5 w-3.5" />
                  Vista previa real
                </Button>
              </div>

              <Button type="submit" size="sm" disabled={saveEditor.pending}>
                <Save className="mr-1.5 h-4 w-4" />
                {saveEditor.pending ? "Guardando..." : "Guardar cambios"}
              </Button>
            </>
          ) : (
            <Badge variant="outline">Solo lectura (Catálogo global)</Badge>
          )}
        </div>
      </div>

      {/* Layout en 2 columnas: Hoja tipo Word a la izquierda + Panel de datos a la derecha */}
      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <div className="lg:col-span-8 space-y-0">
          {!previewMode ? (
            <div className="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 bg-background px-2.5 py-2">
              <select
                aria-label="Estilo de texto"
                defaultValue="p"
                onChange={(e) => runFormat("formatBlock", e.target.value)}
                className="h-8 rounded border border-input bg-transparent px-2 text-xs font-medium"
              >
                <option value="p">Texto normal</option>
                <option value="h1">Título del documento</option>
                <option value="h2">Subtítulo</option>
                <option value="h3">Cláusula / Sección</option>
              </select>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("bold")} title="Negrita">
                <Bold className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("italic")} title="Cursiva">
                <Italic className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("underline")} title="Subrayado">
                <Underline className="h-4 w-4" />
              </Button>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("justifyLeft")} title="Alinear a la izquierda">
                <AlignLeft className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("justifyCenter")} title="Centrar">
                <AlignCenter className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("justifyRight")} title="Alinear a la derecha">
                <AlignRight className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("justifyFull")} title="Justificar">
                <AlignJustify className="h-4 w-4" />
              </Button>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("insertUnorderedList")} title="Lista con viñetas">
                <List className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("insertOrderedList")} title="Lista numerada">
                <ListOrdered className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("insertHorizontalRule")} title="Línea divisoria">
                <Minus className="h-4 w-4" />
              </Button>
              <div className="mx-1 h-5 w-px bg-border" />
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("undo")} title="Deshacer">
                <Undo2 className="h-4 w-4" />
              </Button>
              <Button type="button" size="sm" variant="ghost" className="h-8 w-8 p-0" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormat("redo")} title="Rehacer">
                <Redo2 className="h-4 w-4" />
              </Button>
              <div className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => insertQuickBlock("date_place")}
                >
                  + Lugar y fecha
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 px-2 text-xs"
                  onClick={() => insertQuickBlock("signatures")}
                >
                  <PenLine className="mr-1 h-3 w-3" />
                  + Firmas
                </Button>
              </div>
            </div>
          ) : null}

          <div className={`rounded-b-md border bg-slate-100 dark:bg-muted/30 p-4 sm:p-8 ${previewMode ? "rounded-t-md" : ""}`}>
            {previewMode ? (
              <div
                className="mx-auto min-h-[38rem] max-w-3xl rounded-sm border bg-white p-8 text-sm leading-relaxed text-slate-900 shadow-sm sm:p-12 [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-semibold [&_hr]:my-4 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-2.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
                dangerouslySetInnerHTML={{
                  __html: renderTemplatePreviewHtml(content) || "<p>Escribe contenido en el editor para ver la vista previa.</p>"
                }}
              />
            ) : (
              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                role="textbox"
                aria-label={`Editor visual de ${template.name}`}
                aria-multiline="true"
                onInput={syncFromEditor}
                onBlur={syncFromEditor}
                className="mx-auto min-h-[38rem] max-w-3xl rounded-sm border bg-white p-8 text-sm leading-relaxed text-slate-900 shadow-sm outline-none focus:ring-2 focus:ring-primary/30 sm:p-12 [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:text-base [&_h2]:font-semibold [&_h3]:mb-1.5 [&_h3]:mt-3 [&_h3]:text-sm [&_h3]:font-semibold [&_hr]:my-4 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:mb-2.5 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6"
              />
            )}
          </div>
        </div>

        {/* Panel derecho fijo: insertar datos con un clic */}
        {canEdit ? (
          <div className="lg:col-span-4 lg:sticky lg:top-20 space-y-4">
            <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">Insertar datos automáticos</CardTitle>
              <p className="text-xs text-muted-foreground">
                Haz clic en cualquier dato para colocarlo donde está el cursor en la hoja.
              </p>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={fieldSearch}
                  onChange={(e) => setFieldSearch(e.target.value)}
                  placeholder="Buscar dato (ej. cédula, chasis, precio...)"
                  className="h-8 pl-8 text-xs"
                />
              </div>

              {!fieldSearch.trim() ? (
                <div className="flex flex-wrap gap-1">
                  {CATEGORIES.map((cat) => (
                    <Button
                      key={cat}
                      type="button"
                      size="sm"
                      variant={activeCategory === cat ? "default" : "outline"}
                      className="h-7 px-2 text-xs"
                      onClick={() => setActiveCategory(cat)}
                    >
                      {VARIABLE_CATEGORY_LABELS[cat]}
                    </Button>
                  ))}
                </div>
              ) : null}

              <div className="grid max-h-72 gap-1.5 overflow-y-auto pr-1">
                {catalogFiltered.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insertVariableAtCursor(item.key)}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-2 text-left transition-colors hover:border-primary/40 hover:bg-accent"
                  >
                    <span className="text-xs font-medium text-foreground">+ {item.label}</span>
                    <span className="truncate text-[11px] text-muted-foreground">Ej: {item.sampleValue}</span>
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center justify-between">
                <span>Datos incluidos ({detectedVars.length})</span>
                {unparameterizedCount > 0 ? (
                  <Badge variant="secondary" className="text-[10px]">
                    {unparameterizedCount} líneas ____ por reemplazar
                  </Badge>
                ) : null}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {detectedVars.length === 0 ? (
                <p className="text-xs text-muted-foreground">
                  Todavía no has insertado ningún dato automático en el documento.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {detectedVars.map((key) => {
                    const checked = !excludedVars.has(key);
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center gap-1.5 rounded border bg-muted/30 px-2 py-1 text-xs"
                      >
                        <input type="checkbox" checked={checked} onChange={() => toggleVarRequired(key)} />
                        <span>{getVariableLabel(key)}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              <details className="rounded-md border px-2.5 py-2 text-xs">
                <summary className="cursor-pointer list-none font-medium text-muted-foreground hover:text-foreground flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Settings2 className="h-3.5 w-3.5" />
                    Opciones avanzadas del documento
                  </span>
                  <span>▼</span>
                </summary>
                <div className="mt-3 space-y-2.5 border-t pt-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="editor-phase" className="text-xs">¿Cuándo se exige este documento?</Label>
                    <select
                      id="editor-phase"
                      name="required_phase"
                      defaultValue={initialMeta?.requiredPhase ?? assignment?.defaultPhase ?? "before_invoice"}
                      className="flex h-8 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      {Object.entries(PHASE_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="editor-modality" className="text-xs">¿En qué tipo de venta aplica?</Label>
                    <select
                      id="editor-modality"
                      name="modality"
                      defaultValue={initialMeta?.modality ?? assignment?.defaultModality ?? "all"}
                      className="flex h-8 w-full rounded-md border bg-background px-2 text-xs"
                    >
                      {Object.entries(MODALITY_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="editor-custodian" className="text-xs">Área responsable</Label>
                    <Input
                      id="editor-custodian"
                      name="custodian"
                      defaultValue={initialMeta?.custodian ?? "Operaciones / Legal"}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="editor-signers" className="text-xs">Quiénes firman</Label>
                    <Input
                      id="editor-signers"
                      name="signers"
                      defaultValue={initialMeta?.signers.join(", ") ?? "Comprador, Vendedor"}
                      className="h-8 text-xs"
                    />
                  </div>
                  <input type="hidden" name="annexes" value={initialMeta?.annexes.join(", ") ?? ""} />
                  <div className="space-y-1">
                    <Label htmlFor="editor-note" className="text-xs">Nota de versión</Label>
                    <Input id="editor-note" name="change_note" defaultValue="Actualizado en el editor visual" className="h-8 text-xs" />
                  </div>
                </div>
              </details>
            </CardContent>
          </Card>
        </div>
        ) : (
          <div className="lg:col-span-4 space-y-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Datos automáticos incluidos ({detectedVars.length})</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {detectedVars.map((key) => (
                  <span key={key} className="rounded border border-blue-500/30 bg-blue-500/10 px-2 py-1 text-xs font-medium text-blue-900 dark:text-blue-200">
                    {getVariableLabel(key)}
                  </span>
                ))}
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </form>
  );
}
