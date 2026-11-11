"use client";

import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  approveDocumentTemplateVersionAction,
  createDocumentTemplateAction,
  uploadDocumentTemplateVersionAction
} from "./actions";

interface TemplateVersion {
  id: string;
  versionNo: number;
  status: string;
  fileName: string;
  sha256: string;
  effectiveFrom: string | null;
}

interface Template {
  id: string;
  code: string;
  name: string;
  documentType: string;
  status: string;
  versions: TemplateVersion[];
}

function TemplateCard({ template }: { template: Template }) {
  const upload = useToastAction(uploadDocumentTemplateVersionAction);
  const approve = useToastAction(approveDocumentTemplateVersionAction);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span>{template.code} · {template.name}</span>
          <Badge variant={template.status === "active" ? "default" : "outline"}>{template.status === "active" ? "Activa" : "Borrador"}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-xs text-muted-foreground">Tipo: {template.documentType}. Las versiones aprobadas/retiradas son inmutables.</p>

        <form action={upload.submit} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_auto]">
          <input type="hidden" name="template_id" value={template.id} />
          <div className="space-y-1">
            <Label htmlFor={`template-file-${template.id}`}>Archivo</Label>
            <Input id={`template-file-${template.id}`} name="file" type="file" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`template-note-${template.id}`}>Nota de cambio</Label>
            <Input id={`template-note-${template.id}`} name="change_note" placeholder="Versión inicial" />
          </div>
          <div className="flex items-end">
            <Button type="submit" size="sm" disabled={upload.pending}>Cargar borrador</Button>
          </div>
        </form>

        <ul className="space-y-2">
          {template.versions.map((version) => (
            <li key={version.id} className="space-y-2 rounded-lg border p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">v{version.versionNo} · {version.fileName}</p>
                  <p className="font-mono text-[10px] text-muted-foreground break-all">{version.sha256}</p>
                  {version.effectiveFrom ? <p className="text-xs text-muted-foreground">Vigente desde {version.effectiveFrom}</p> : null}
                </div>
                <Badge variant={version.status === "approved" ? "default" : "outline"}>
                  {version.status === "approved" ? "Aprobada" : version.status === "retired" ? "Retirada" : "Borrador"}
                </Badge>
              </div>
              {version.status === "draft" ? (
                <form action={approve.submit} className="flex flex-wrap items-end gap-2">
                  <input type="hidden" name="version_id" value={version.id} />
                  <div className="space-y-1">
                    <Label htmlFor={`template-effective-${version.id}`}>Vigente desde</Label>
                    <Input id={`template-effective-${version.id}`} name="effective_from" type="date" defaultValue={today} required />
                  </div>
                  <Button type="submit" size="sm" variant="outline" disabled={approve.pending}>Aprobar versión</Button>
                </form>
              ) : null}
            </li>
          ))}
        </ul>
        {template.versions.length === 0 ? <p className="text-sm text-muted-foreground">Sin versiones cargadas.</p> : null}
      </CardContent>
    </Card>
  );
}

export function DocumentTemplatesClient({ templates }: { templates: Template[] }) {
  const create = useToastAction(createDocumentTemplateAction);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader><CardTitle>Nueva plantilla</CardTitle></CardHeader>
        <CardContent>
          <form action={create.submit} className="grid gap-3 sm:grid-cols-[120px_1fr_1fr_auto]">
            <div className="space-y-1">
              <Label htmlFor="template-code">Código</Label>
              <Input id="template-code" name="code" placeholder="contrato" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="template-name">Nombre</Label>
              <Input id="template-name" name="name" placeholder="Contrato de compraventa" required />
            </div>
            <div className="space-y-1">
              <Label htmlFor="template-type">Tipo</Label>
              <Input id="template-type" name="document_type" placeholder="contrato" required />
            </div>
            <div className="flex items-end">
              <Button type="submit" size="sm" disabled={create.pending}>Crear plantilla</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {templates.map((template) => <TemplateCard key={template.id} template={template} />)}
      {templates.length === 0 ? <p className="text-sm text-muted-foreground">Aún no hay plantillas registradas.</p> : null}
    </div>
  );
}
