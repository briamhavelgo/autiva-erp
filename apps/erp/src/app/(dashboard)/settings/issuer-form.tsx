"use client";

import { useState, ChangeEvent } from "react";
import { Button, HelpTooltip, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Textarea, Card, CardContent } from "@autiva/ui/components";
import { Plus, Trash2, Upload, X, Building2 } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { formatCedula, formatPhone, formatRnc } from "@/lib/format";
import { HelpLabel } from "@/components/help-label";
import { REFERENCE_LINKS } from "@/lib/reference-links";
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
  logo_url?: string | null;
  theme_color?: string | null;
};

export function IssuerForm({ issuer }: { issuer: Issuer }) {
  const { submit, pending } = useToastAction(updateIssuerAction);
  const [documentType, setDocumentType] = useState<"rnc" | "cedula">(issuer.issuer_document_type === "cedula" ? "cedula" : "rnc");
  const [document, setDocument] = useState(() => issuer.issuer_document ?? issuer.rnc ?? "");
  const [phones, setPhones] = useState(() => {
    const values = (issuer.phone ?? "").split(/\s*\/\s*/).filter(Boolean);
    return values.length > 0 ? values.map((value) => formatPhone(value)) : [""];
  });

  const [logoPreview, setLogoPreview] = useState<string | null>(issuer.logo_url ?? null);

  const updatePhone = (index: number, value: string) => {
    setPhones((current) => current.map((phone, phoneIndex) => phoneIndex === index ? formatPhone(value) : phone));
  };

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (logoPreview && logoPreview !== issuer.logo_url) URL.revokeObjectURL(logoPreview);
    setLogoPreview(URL.createObjectURL(file));
  };

  const removeLogo = () => {
    if (logoPreview && logoPreview !== issuer.logo_url) URL.revokeObjectURL(logoPreview);
    setLogoPreview(null);
  };

  return (
    <form action={submit} className="space-y-8">
      {/* Sección 1: Datos Fiscales */}
      <Card>
        <CardContent className="pt-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3">
            <Building2 className="h-5 w-5 text-brand" />
            <h3 className="font-semibold text-base">Información Comercial y Fiscal</h3>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
               <HelpLabel htmlFor="issuer-name" help="Nombre con el que opera el concesionario y que aparecerá en la plataforma y los documentos.">Nombre comercial *</HelpLabel>
              <Input id="issuer-name" name="name" defaultValue={issuer.name} required />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="issuer-legal-name" help="Nombre legal registrado ante la DGII y utilizado como razón social del emisor.">Razón social *</HelpLabel>
              <Input id="issuer-legal-name" name="legal_name" defaultValue={issuer.legal_name ?? ""} required />
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="issuer-document-type" help="Selecciona si el emisor fiscal se identifica con un RNC de empresa o con una cédula de persona.">Tipo de documento *</HelpLabel>
              <Select name="document_type" value={documentType} onValueChange={(value) => { setDocumentType(value as "rnc" | "cedula"); setDocument(""); }}>
                <SelectTrigger id="issuer-document-type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="rnc">RNC</SelectItem><SelectItem value="cedula">Cédula</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
               <HelpLabel htmlFor="issuer-document" help={documentType === "rnc" ? "RNC de 9 dígitos del concesionario. Debe corresponder a la razón social registrada." : "Cédula dominicana de 11 dígitos del emisor persona física."} href={documentType === "rnc" ? REFERENCE_LINKS.rnc : REFERENCE_LINKS.cedula} linkLabel={`Consultar ${documentType === "rnc" ? "RNC" : "cédula"} en DGII`}>{documentType === "rnc" ? "RNC" : "Cédula"} *</HelpLabel>
              <Input id="issuer-document" name="document" inputMode="numeric" value={documentType === "rnc" ? formatRnc(document) : formatCedula(document)} onChange={(event) => setDocument(event.target.value)} required />
            </div>
            <div className="grid gap-2">
               <HelpLabel help="Uno o más teléfonos oficiales que se mostrarán como contacto del concesionario.">Teléfonos *</HelpLabel>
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
               <HelpLabel htmlFor="issuer-email" help="Correo oficial del concesionario para contacto y documentos.">Correo electrónico *</HelpLabel>
              <Input id="issuer-email" name="email" type="email" defaultValue={issuer.email ?? ""} required />
            </div>
            <div className="grid gap-2 md:col-span-2">
               <HelpLabel htmlFor="issuer-address" help="Dirección fiscal y comercial que debe aparecer en los documentos del concesionario.">Dirección *</HelpLabel>
              <Textarea id="issuer-address" name="address" defaultValue={issuer.address ?? ""} required rows={3} />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Sección 2: Logo Corporativo */}
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div className="flex items-center gap-2 border-b pb-3">
            <Upload className="h-5 w-5 text-brand" />
            <h3 className="font-semibold text-base">Logo del Concesionario</h3>
          </div>

          <div className="flex items-center gap-4">
            <input
              id="logo-upload"
              type="file"
              name="logo"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={handleLogoChange}
              className="hidden"
            />
            {logoPreview ? (
              <div className="relative h-20 w-28 overflow-hidden rounded-lg border bg-muted p-1">
                {/* eslint-disable-next-line @next/next/no-img-element -- logo remoto puede ser SVG o preview blob:; next/image no optimiza SVG sin dangerouslyAllowSVG */}
                <img src={logoPreview} alt="Logo concesionario" className="h-full w-full object-contain" />
                <button
                  type="button"
                  onClick={removeLogo}
                  className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black"
                  title="Quitar logo"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <label htmlFor="logo-upload" className="flex h-20 w-28 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed hover:border-brand hover:bg-brand/5 transition-colors">
                <Upload className="h-6 w-6 text-muted-foreground mb-1" />
                <span className="text-[10px] text-muted-foreground">Subir Logo</span>
              </label>
            )}

            <div className="text-xs text-muted-foreground space-y-1">
               <p className="flex items-center gap-1 font-medium text-foreground">
                 Formatos compatibles: PNG, SVG, WEBP o JPG.
                 <HelpTooltip text="Logo que se mostrará en el encabezado de la plataforma, facturas fiscales y contratos PDF." />
               </p>
              <p>Este logo se usará en el encabezado de la plataforma y en todos los comprobantes fiscales y contratos PDF generados.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Button type="submit" size="lg" disabled={pending} className="w-full whitespace-normal sm:w-auto">
        {pending ? "Guardando..." : "Guardar Cambios de Configuración"}
      </Button>
    </form>
  );
}
