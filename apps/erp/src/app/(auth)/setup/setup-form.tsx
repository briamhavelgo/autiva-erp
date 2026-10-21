"use client";

import { useState, useActionState, ChangeEvent } from "react";
import { Button, HelpTooltip, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { Building2, Upload, X, Palette, FileText } from "lucide-react";
import { createDealerAction, type SetupState } from "./actions";
import { ThemeSelector } from "@/components/theme-selector";
import { HelpLabel } from "@/components/help-label";
import { REFERENCE_LINKS } from "@/lib/reference-links";

const initialState: SetupState = {};

function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

export function SetupForm() {
  const [state, action, pending] = useActionState(createDealerAction, initialState);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [isSlugManuallyEdited, setIsSlugManuallyEdited] = useState(false);

  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [docType, setDocType] = useState<"rnc" | "cedula">("rnc");

  const handleNameChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setName(val);
    if (!isSlugManuallyEdited) {
      setSlug(slugify(val));
    }
  };

  const handleSlugChange = (e: ChangeEvent<HTMLInputElement>) => {
    setSlug(slugify(e.target.value));
    setIsSlugManuallyEdited(true);
  };

  const handleLogoChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(URL.createObjectURL(file));
  };

  const removeLogo = () => {
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(null);
  };

  return (
    <form action={action} className="space-y-8">
      {/* Sección 1: Información Principal */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-2">
          <Building2 className="h-5 w-5 text-brand" />
          <h2 className="text-base font-semibold">1. Datos del Concesionario</h2>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
             <HelpLabel htmlFor="name" help="Nombre con el que se conocerá tu concesionario dentro del ERP y en sus documentos.">Nombre comercial *</HelpLabel>
            <Input
              id="name"
              name="name"
              placeholder="e.g. Autos del Caribe"
              value={name}
              onChange={handleNameChange}
              required
            />
          </div>

          <div className="grid gap-2">
             <HelpLabel htmlFor="slug" help="Identificador único del espacio de trabajo en la URL. Se genera desde el nombre comercial y puede ajustarse si está disponible.">Identificador URL (slug) *</HelpLabel>
            <Input
              id="slug"
              name="slug"
              placeholder="autos-del-caribe"
              value={slug}
              onChange={handleSlugChange}
              required
            />
            <p className="text-[11px] text-muted-foreground">Generado automáticamente. Usado para el espacio de trabajo.</p>
          </div>

          <div className="grid gap-2">
             <HelpLabel htmlFor="legal_name" help="Nombre legal registrado ante la DGII. Es opcional durante el setup, pero se requiere para emitir documentos fiscales.">Razón Social (opcional)</HelpLabel>
            <Input id="legal_name" name="legal_name" placeholder="Autos del Caribe SRL" />
          </div>

          <div className="grid gap-2">
             <HelpLabel help="Selecciona si el concesionario se identifica fiscalmente con RNC o con cédula.">Tipo de Documento Emisor</HelpLabel>
            <Select name="issuer_document_type" value={docType} onValueChange={(v) => setDocType(v as "rnc" | "cedula")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="rnc">RNC</SelectItem>
                <SelectItem value="cedula">Cédula</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
             <HelpLabel htmlFor="issuer_document" help={docType === "rnc" ? "RNC de 9 dígitos del concesionario." : "Cédula dominicana de 11 dígitos del emisor."} href={docType === "rnc" ? REFERENCE_LINKS.rnc : REFERENCE_LINKS.cedula} linkLabel={`Consultar ${docType === "rnc" ? "RNC" : "cédula"} en DGII`}>{docType === "rnc" ? "Número de RNC" : "Número de Cédula"}</HelpLabel>
            <Input
              id="issuer_document"
              name="issuer_document"
              placeholder={docType === "rnc" ? "130-12345-6" : "001-0000000-0"}
            />
          </div>

          <div className="grid gap-2">
             <HelpLabel htmlFor="phone" help="Teléfono principal para contactar al concesionario.">Teléfono de contacto</HelpLabel>
            <Input id="phone" name="phone" placeholder="809-555-0100" />
          </div>

          <div className="grid gap-2">
             <HelpLabel htmlFor="email" help="Correo oficial del concesionario para comunicaciones y documentos.">Correo oficial</HelpLabel>
            <Input id="email" name="email" type="email" placeholder="contacto@autosdelcaribe.com" />
          </div>

          <div className="grid gap-2 md:col-span-2">
             <HelpLabel htmlFor="address" help="Dirección física o fiscal del concesionario.">Dirección física</HelpLabel>
            <Input id="address" name="address" placeholder="Av. 27 de Febrero #45, Santo Domingo" />
          </div>
        </div>
      </section>

      {/* Sección 2: Logo Corporativo */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-2">
          <FileText className="h-5 w-5 text-brand" />
          <h2 className="text-base font-semibold">2. Logo Corporativo</h2>
        </div>

        <div className="flex items-center gap-4">
          <input
            id="logo-upload-setup"
            type="file"
            name="logo"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            onChange={handleLogoChange}
            className="hidden"
          />
          {logoPreview ? (
            <div className="relative h-20 w-20 overflow-hidden rounded-lg border bg-muted p-1">
              {/* eslint-disable-next-line @next/next/no-img-element -- preview local (blob:), next/image solo lo puede mostrar sin optimizar */}
              <img src={logoPreview} alt="Logo preview" className="h-full w-full object-contain" />
              <button
                type="button"
                onClick={removeLogo}
                className="absolute right-1 top-1 rounded-full bg-black/60 p-1 text-white hover:bg-black"
                title="Quitar logo"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <label htmlFor="logo-upload-setup" className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed hover:border-brand hover:bg-brand/5 transition-colors">
              <Upload className="h-6 w-6 text-muted-foreground mb-1" />
               <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                 Subir Logo
                 <HelpTooltip text="Logo que aparecerá en el encabezado del ERP, facturas y contratos PDF." />
               </span>
            </label>
          )}

          <div className="text-xs text-muted-foreground space-y-1">
            <p className="font-medium text-foreground">Formatos recomendados: PNG, SVG, WEBP o JPG.</p>
            <p>Este logo aparecerá en el encabezado del ERP y en las facturas y contratos PDF emitidos.</p>
          </div>
        </div>
      </section>

      {/* Sección 3: Personalización del Tema */}
      <section className="space-y-4">
        <div className="flex items-center gap-2 border-b pb-2">
          <Palette className="h-5 w-5 text-brand" />
          <h2 className="text-base font-semibold">3. Color del Sistema</h2>
        </div>

         <p className="flex items-center gap-1 text-xs text-muted-foreground">
           Selecciona el tema de color principal de tu concesionario. Al hacer clic en un color, la interfaz cambiará en vivo para que puedas probarlo.
           <HelpTooltip text="El tema se aplica a la interfaz del concesionario y puede cambiarse más adelante desde la configuración." />
         </p>

        <ThemeSelector />
      </section>

      {state.error ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{state.error}</p>
      ) : null}

      <Button type="submit" size="lg" className="w-full font-semibold" disabled={pending}>
        {pending ? "Creando espacio de trabajo…" : "Crear mi Concesionario"}
      </Button>
    </form>
  );
}
