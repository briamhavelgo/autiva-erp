"use client";

import { useState } from "react";
import { Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea } from "@autiva/ui/components";
import { Plus, Trash2 } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { formatCedula, formatPhone, formatRnc } from "@/lib/format";
import { updateIssuerAction } from "./actions";

type Issuer = {
  name: string;
  legal_name: string | null;
  rnc: string | null;
  issuer_document_type: string | null;
  issuer_document: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
};

export function IssuerForm({ issuer }: { issuer: Issuer }) {
  const { submit, pending } = useToastAction(updateIssuerAction);
  const [documentType, setDocumentType] = useState<"rnc" | "cedula">(issuer.issuer_document_type === "cedula" ? "cedula" : "rnc");
  const [document, setDocument] = useState(() => issuer.issuer_document ?? issuer.rnc ?? "");
  const [phones, setPhones] = useState(() => {
    const values = (issuer.phone ?? "").split(/\s*\/\s*/).filter(Boolean);
    return values.length > 0 ? values.map((value) => formatPhone(value)) : [""];
  });

  const updatePhone = (index: number, value: string) => {
    setPhones((current) => current.map((phone, phoneIndex) => phoneIndex === index ? formatPhone(value) : phone));
  };

  return (
    <form action={submit} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="issuer-name">Nombre comercial *</Label>
          <Input id="issuer-name" name="name" defaultValue={issuer.name} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="issuer-legal-name">Razón social *</Label>
          <Input id="issuer-legal-name" name="legal_name" defaultValue={issuer.legal_name ?? ""} required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="issuer-document-type">Tipo de documento *</Label>
          <Select name="document_type" value={documentType} onValueChange={(value) => { setDocumentType(value as "rnc" | "cedula"); setDocument(""); }}>
            <SelectTrigger id="issuer-document-type"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="rnc">RNC</SelectItem><SelectItem value="cedula">Cédula</SelectItem></SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="issuer-document">{documentType === "rnc" ? "RNC" : "Cédula"} *</Label>
          <Input id="issuer-document" name="document" inputMode="numeric" value={documentType === "rnc" ? formatRnc(document) : formatCedula(document)} onChange={(event) => setDocument(event.target.value)} required />
        </div>
        <div className="grid gap-2">
          <Label>Teléfonos *</Label>
          <div className="space-y-2">
            {phones.map((phone, index) => (
              <div key={index} className="flex gap-2">
                <Input id={`issuer-phone-${index}`} name="phone" type="tel" value={phone} onChange={(event) => updatePhone(index, event.target.value)} placeholder="809-555-0101" required />
                {phones.length > 1 ? <Button type="button" variant="ghost" size="icon" aria-label="Eliminar teléfono" onClick={() => setPhones((current) => current.filter((_, phoneIndex) => phoneIndex !== index))}><Trash2 /></Button> : null}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => setPhones((current) => [...current, ""])}><Plus /> Agregar teléfono</Button>
          </div>
        </div>
        <div className="grid gap-2 md:col-span-2">
          <Label htmlFor="issuer-email">Correo electrónico *</Label>
          <Input id="issuer-email" name="email" type="email" defaultValue={issuer.email ?? ""} required />
        </div>
        <div className="grid gap-2 md:col-span-2">
          <Label htmlFor="issuer-address">Dirección *</Label>
          <Textarea id="issuer-address" name="address" defaultValue={issuer.address ?? ""} required rows={3} />
        </div>
      </div>
      <Button type="submit" disabled={pending}>{pending ? "Guardando..." : "Guardar datos del emisor"}</Button>
    </form>
  );
}
