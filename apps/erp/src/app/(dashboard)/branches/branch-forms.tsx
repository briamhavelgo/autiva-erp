"use client";

import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@eltanque/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { createBranchAction, createDocumentAction, createSopAction } from "./actions";

export function BranchForm() {
  const { submit, pending } = useToastAction(createBranchAction);
  return (
    <form action={submit} className="grid gap-3 md:grid-cols-2">
      <div className="grid gap-1"><Label htmlFor="br-name">Nombre *</Label><Input id="br-name" name="name" required /></div>
      <div className="grid gap-1"><Label htmlFor="br-phone">Teléfono</Label><Input id="br-phone" name="phone" /></div>
      <div className="grid gap-1 md:col-span-2"><Label htmlFor="br-address">Dirección</Label><Input id="br-address" name="address" /></div>
      <div className="md:col-span-2"><Button type="submit" size="sm" disabled={pending}>Crear oficina</Button></div>
    </form>
  );
}

export function SopForm() {
  const { submit, pending } = useToastAction(createSopAction);
  return (
    <form action={submit} className="grid gap-3">
      <div className="grid gap-1"><Label htmlFor="sop-title">Título *</Label><Input id="sop-title" name="title" required /></div>
      <div className="grid gap-1">
        <Label>Categoría</Label>
        <Select name="category" defaultValue="operaciones">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="ventas">Ventas</SelectItem><SelectItem value="inventario">Inventario</SelectItem>
            <SelectItem value="taller">Taller</SelectItem><SelectItem value="finanzas">Finanzas</SelectItem><SelectItem value="operaciones">Operaciones</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="sop-content">Contenido</Label><Textarea id="sop-content" name="content" rows={4} /></div>
      <div><Button type="submit" size="sm" disabled={pending}>Guardar SOP</Button></div>
    </form>
  );
}

export function DocumentForm() {
  const { submit, pending } = useToastAction(createDocumentAction);
  return (
    <form action={submit} className="grid gap-3">
      <div className="grid gap-1"><Label htmlFor="doc-title">Título *</Label><Input id="doc-title" name="title" required /></div>
      <div className="grid gap-1">
        <Label>Categoría</Label>
        <Select name="category" defaultValue="general">
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="general">General</SelectItem><SelectItem value="contrato">Contrato</SelectItem><SelectItem value="legal">Legal</SelectItem></SelectContent>
        </Select>
      </div>
      <div className="grid gap-1"><Label htmlFor="doc-url">URL / Ruta del archivo</Label><Input id="doc-url" name="file_path" /></div>
      <div className="grid gap-1"><Label htmlFor="doc-mime">Tipo MIME</Label><Input id="doc-mime" name="mime_type" placeholder="application/pdf" /></div>
      <div><Button type="submit" size="sm" disabled={pending}>Registrar documento</Button></div>
    </form>
  );
}
