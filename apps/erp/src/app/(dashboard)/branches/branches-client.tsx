"use client";

import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus, Download, Trash2, FileText } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { HelpLabel } from "@/components/help-label";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RoleGate } from "@/components/role-gate";
import { fmtDate } from "@/lib/format";
import { useToastAction } from "@/lib/use-toast-action";
import { createBranchAction, createDocumentAction, createSopAction, deleteDocumentAction } from "./actions";

export interface BranchRow {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
}

export interface SopRow {
  id: string;
  title: string;
  category: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface DocumentRow {
  id: string;
  name: string;
  category: string | null;
  file_path: string | null;
  mime: string | null;
  size: number | null;
  created_at: string;
}

function fmtSize(bytes: number | null): string {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const branchColumns: Column<BranchRow>[] = [
  { key: "name", header: "Nombre", sortValue: (b) => b.name, cell: (b) => <span className="font-medium">{b.name}</span> },
  { key: "address", header: "Dirección", cell: (b) => <span className="text-muted-foreground">{b.address || "-"}</span> },
  { key: "phone", header: "Contacto", cell: (b) => <span className="text-muted-foreground">{b.phone || "-"}</span> }
];

const sopColumns: Column<SopRow>[] = [
  { key: "title", header: "Título", sortValue: (s) => s.title, cell: (s) => <span className="font-medium">{s.title}</span> },
  { key: "category", header: "Categoría", sortValue: (s) => s.category ?? "", cell: (s) => <span className="capitalize">{s.category}</span> },
  { key: "created_at", header: "Creado", cell: (s) => <span className="text-xs">{fmtDate(s.created_at)}</span> },
  { key: "updated_at", header: "Actualizado", cell: (s) => <span className="text-xs text-muted-foreground">{s.updated_at ? fmtDate(s.updated_at) : "-"}</span> }
];

function DocumentActions({ doc, role }: { doc: DocumentRow; role: string }) {
  const deleteAction = useToastAction(deleteDocumentAction);

  return (
    <div className="flex items-center justify-end gap-2">
      {doc.file_path ? (
        <Button variant="ghost" size="icon" asChild title="Ver/Descargar archivo">
          <a href={`/api/documents/${doc.id}`} target="_blank" rel="noopener noreferrer">
            <Download className="h-4 w-4 text-brand" />
          </a>
        </Button>
      ) : null}
      <RoleGate role={role} module="branches">
        <ConfirmDialog
          title="¿Eliminar documento?"
          description={`Esta acción eliminará el archivo "${doc.name}" permanentemente.`}
          action={deleteAction.submit}
          confirmLabel="Eliminar"
          destructive
          hiddenInputs={[{ name: "document_id", value: doc.id }]}
          trigger={
            <Button variant="ghost" size="icon" title="Eliminar documento">
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          }
        />
      </RoleGate>
    </div>
  );
}

export function BranchesClient({
  branches,
  sops,
  documents,
  role
}: {
  branches: BranchRow[];
  sops: SopRow[];
  documents: DocumentRow[];
  role: string;
}) {
  const docColumns: Column<DocumentRow>[] = [
    {
      key: "name",
      header: "Título",
      sortValue: (d) => d.name,
      cell: (d) => (
        <div className="flex items-center gap-2 font-medium">
          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          <span>{d.name}</span>
        </div>
      )
    },
    { key: "category", header: "Categoría", sortValue: (d) => d.category ?? "", cell: (d) => <span className="capitalize">{d.category}</span> },
    { key: "mime", header: "Tipo", cell: (d) => <span className="font-mono text-xs">{d.mime ? d.mime.split("/")[1] ?? d.mime : "-"}</span> },
    { key: "size", header: "Tamaño", cell: (d) => <span className="text-xs text-muted-foreground">{fmtSize(d.size)}</span> },
    { key: "created_at", header: "Fecha", cell: (d) => <span className="text-xs">{fmtDate(d.created_at)}</span> },
    {
      key: "actions",
      header: "",
      className: "text-right",
      cell: (d) => <DocumentActions doc={d} role={role} />
    }
  ];

  return (
    <Tabs defaultValue="branches">
      <TabsList>
        <TabsTrigger value="branches">Oficinas</TabsTrigger>
        <TabsTrigger value="sops">SOPs</TabsTrigger>
        <TabsTrigger value="documents">Documentos</TabsTrigger>
      </TabsList>

      <TabsContent value="branches" className="space-y-4">
        <DataTable
          data={branches}
          columns={branchColumns}
          searchKeys={["name", "address"]}
          emptyTitle="Sin oficinas"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="branches">
              <FormDialog
                title="Nueva oficina"
                action={createBranchAction}
                submitLabel="Crear oficina"
                trigger={<Button><Plus /> Nueva oficina</Button>}
              >
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="br-name" help="Nombre con el que se identificará la oficina o sucursal.">Nombre *</HelpLabel>
                      <Input id="br-name" name="name" required />
                    </div>
                    <div className="grid gap-2">
                       <HelpLabel htmlFor="br-phone" help="Teléfono de contacto de la oficina o sucursal.">Teléfono</HelpLabel>
                      <Input id="br-phone" name="phone" />
                    </div>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="br-address" help="Dirección física donde opera la oficina o sucursal.">Dirección</HelpLabel>
                    <Input id="br-address" name="address" />
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="sops" className="space-y-4">
        <DataTable
          data={sops}
          columns={sopColumns}
          searchKeys={["title", "category"]}
          emptyTitle="Sin SOPs"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="branches">
              <FormDialog
                title="Nuevo SOP"
                description="Procedimiento operativo estándar."
                action={createSopAction}
                submitLabel="Guardar SOP"
                trigger={<Button><Plus /> Nuevo SOP</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="sop-title" help="Nombre breve y reconocible del procedimiento operativo estándar.">Título *</HelpLabel>
                    <Input id="sop-title" name="title" required />
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel help="Área del concesionario a la que pertenece el procedimiento.">Categoría</HelpLabel>
                    <Select name="category" defaultValue="operaciones">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ventas">Ventas</SelectItem>
                        <SelectItem value="inventario">Inventario</SelectItem>
                        <SelectItem value="taller">Taller</SelectItem>
                        <SelectItem value="finanzas">Finanzas</SelectItem>
                        <SelectItem value="operaciones">Operaciones</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="sop-content" help="Pasos, responsables y reglas que componen el procedimiento.">Contenido</HelpLabel>
                    <Textarea id="sop-content" name="content" rows={4} />
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>

      <TabsContent value="documents" className="space-y-4">
        <DataTable
          data={documents}
          columns={docColumns}
          searchKeys={["name", "category"]}
          emptyTitle="Sin documentos"
          pageSize={10}
          toolbar={
            <RoleGate role={role} module="branches">
              <FormDialog
                title="Subir documento"
                action={createDocumentAction}
                submitLabel="Subir documento"
                trigger={<Button><Plus /> Subir documento</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="doc-title" help="Nombre con el que se identificará el documento dentro del repositorio.">Título *</HelpLabel>
                    <Input id="doc-title" name="title" placeholder="e.g. Contrato de Alquiler" required />
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel help="Clasificación que facilita encontrar el documento posteriormente.">Categoría</HelpLabel>
                    <Select name="category" defaultValue="general">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="general">General</SelectItem>
                        <SelectItem value="contrato">Contrato</SelectItem>
                        <SelectItem value="legal">Legal</SelectItem>
                        <SelectItem value="financiero">Financiero</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                     <HelpLabel htmlFor="doc-file" help="Archivo que se guardará en el repositorio. Acepta PDF, DOCX, PNG o JPG de hasta 10 MB.">Archivo *</HelpLabel>
                    <Input
                      id="doc-file"
                      name="file"
                      type="file"
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                      required
                      className="cursor-pointer"
                    />
                    <p className="text-xs text-muted-foreground">PDF, DOCX, PNG o JPG hasta 10 MB</p>
                  </div>
                </div>
              </FormDialog>
            </RoleGate>
          }
        />
      </TabsContent>
    </Tabs>
  );
}
