"use client";

import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, Tabs, TabsContent, TabsList, TabsTrigger } from "@autiva/ui/components";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { RoleGate } from "@/components/role-gate";
import { fmtDate } from "@/lib/format";
import { createBranchAction, createDocumentAction, createSopAction } from "./actions";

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
  mime: string | null;
  created_at: string;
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

const docColumns: Column<DocumentRow>[] = [
  { key: "name", header: "Título", sortValue: (d) => d.name, cell: (d) => <span className="font-medium">{d.name}</span> },
  { key: "category", header: "Categoría", sortValue: (d) => d.category ?? "", cell: (d) => <span className="capitalize">{d.category}</span> },
  { key: "mime", header: "Tipo", cell: (d) => <span className="font-mono text-xs">{d.mime || "-"}</span> },
  { key: "created_at", header: "Fecha", cell: (d) => <span className="text-xs">{fmtDate(d.created_at)}</span> }
];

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
                      <Label htmlFor="br-name">Nombre *</Label>
                      <Input id="br-name" name="name" required />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="br-phone">Teléfono</Label>
                      <Input id="br-phone" name="phone" />
                    </div>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="br-address">Dirección</Label>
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
                    <Label htmlFor="sop-title">Título *</Label>
                    <Input id="sop-title" name="title" required />
                  </div>
                  <div className="grid gap-2">
                    <Label>Categoría</Label>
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
                    <Label htmlFor="sop-content">Contenido</Label>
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
                title="Registrar documento"
                action={createDocumentAction}
                submitLabel="Registrar"
                trigger={<Button><Plus /> Registrar documento</Button>}
              >
                <div className="space-y-3">
                  <div className="grid gap-2">
                    <Label htmlFor="doc-title">Título *</Label>
                    <Input id="doc-title" name="title" required />
                  </div>
                  <div className="grid gap-2">
                    <Label>Categoría</Label>
                    <Select name="category" defaultValue="general">
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="general">General</SelectItem>
                        <SelectItem value="contrato">Contrato</SelectItem>
                        <SelectItem value="legal">Legal</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="doc-url">URL / Ruta del archivo</Label>
                    <Input id="doc-url" name="file_path" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="doc-mime">Tipo MIME</Label>
                    <Input id="doc-mime" name="mime_type" placeholder="application/pdf" />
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
