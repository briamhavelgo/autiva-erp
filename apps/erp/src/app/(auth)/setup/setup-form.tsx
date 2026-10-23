"use client";

import { useActionState, useState, type ChangeEvent } from "react";
import Image from "next/image";
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { Building2, Check, ChevronLeft, ChevronRight, FileText, MapPin, Palette, Upload, X } from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import { HelpLabel } from "@/components/help-label";
import { ThemeSelector } from "@/components/theme-selector";
import { validateDocument } from "@/lib/document-validation";
import { formatCedula, formatRnc } from "@/lib/format";
import { REFERENCE_LINKS } from "@/lib/reference-links";
import { completeDealerSetupAction, createDealerAction, type SetupState } from "./actions";

export interface SetupDealerData {
  name: string;
  slug: string;
  legal_name: string | null;
  issuer_document_type: "rnc" | "cedula";
  issuer_document: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  theme_color: string | null;
}

type SetupMode = "create" | "complete";
type Step = 0 | 1 | 2 | 3;

const STEPS = [
  { title: "Negocio", icon: Building2 },
  { title: "Fiscal", icon: FileText },
  { title: "Contacto", icon: MapPin },
  { title: "Marca y confirmar", icon: Palette }
] as const;

const THEME_COLOR = /^#[0-9a-fA-F]{6}$/;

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

function SectionHeader({ icon: Icon, title, description }: { icon: typeof Building2; title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
        <Icon className="h-5 w-5" />
      </div>
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

export function SetupWizard({ mode, dealer }: { mode: SetupMode; dealer?: SetupDealerData | null }) {
  const [step, setStep] = useState<Step>(0);
  const [stepError, setStepError] = useState<string | null>(null);
  const [state, action, pending] = useActionState<SetupState, FormData>(
    mode === "create" ? createDealerAction : completeDealerSetupAction,
    {}
  );

  const [name, setName] = useState(dealer?.name ?? "");
  const [slug, setSlug] = useState(dealer?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(mode === "complete");
  const [legalName, setLegalName] = useState(dealer?.legal_name ?? "");
  const [docType, setDocType] = useState<"rnc" | "cedula">(dealer?.issuer_document_type ?? "rnc");
  const [issuerDocument, setIssuerDocument] = useState(dealer?.issuer_document ?? "");
  const [phone, setPhone] = useState(dealer?.phone ?? "");
  const [email, setEmail] = useState(dealer?.email ?? "");
  const [address, setAddress] = useState(dealer?.address ?? "");
  const [themeColor, setThemeColor] = useState(
    dealer?.theme_color && THEME_COLOR.test(dealer.theme_color) ? dealer.theme_color : "#0ea5e9"
  );
  const [logoPreview, setLogoPreview] = useState<string | null>(dealer?.logo_url ?? null);
  const [logoName, setLogoName] = useState<string | null>(null);

  const handleName = (value: string) => {
    setName(value);
    if (mode === "create" && !slugTouched) setSlug(slugify(value));
  };

  const handleLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (logoPreview && logoPreview.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoPreview(URL.createObjectURL(file));
    setLogoName(file.name);
  };

  const removeLogo = () => {
    if (logoPreview && logoPreview.startsWith("blob:")) URL.revokeObjectURL(logoPreview);
    setLogoPreview(null);
    setLogoName(null);
    const input = document.getElementById("setup-logo") as HTMLInputElement | null;
    if (input) input.value = "";
  };

  const validateStep = (current: Step): string | null => {
    if (current === 0) {
      if (name.trim().length < 2) return "Escribe el nombre comercial.";
      if (mode === "create" && !/^[a-z0-9-]{2,}$/.test(slug)) return "El identificador URL solo admite minúsculas, números y guiones.";
      if (legalName.trim().length < 2) return "Escribe la razón social.";
    }
    if (current === 1) {
      const digits = issuerDocument.replace(/\D/g, "");
      if (!digits) return "Escribe el RNC o la cédula.";
      if (!validateDocument(digits, docType).verified) return docType === "rnc" ? "El RNC no es válido." : "La cédula no es válida.";
    }
    if (current === 2) {
      if (phone.replace(/\D/g, "").length < 7) return "Escribe un teléfono válido.";
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return "Escribe un correo válido.";
      if (address.trim().length < 5) return "Escribe la dirección.";
    }
    return null;
  };

  const goNext = () => {
    const error = validateStep(step);
    if (error) {
      setStepError(error);
      return;
    }
    setStepError(null);
    setStep((current) => Math.min(current + 1, 3) as Step);
  };

  const goBack = () => {
    setStepError(null);
    setStep((current) => Math.max(current - 1, 0) as Step);
  };

  const canSubmit = ([0, 1, 2] as const).every((index) => !validateStep(index));
  const formattedDocument = docType === "rnc" ? formatRnc(issuerDocument) : formatCedula(issuerDocument);

  return (
    <form action={action} className="space-y-6">
      <div className="space-y-4">
        <div className="flex items-center gap-1 sm:gap-2">
          {STEPS.map((item, index) => {
            const Icon = item.icon;
            const complete = index < step;
            const active = index === step;
            return (
              <div key={item.title} className="flex min-w-0 flex-1 items-center gap-1.5">
                <div
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-xs font-semibold transition-colors",
                    complete && "border-brand bg-brand text-brand-foreground",
                    active && "border-brand text-brand",
                    !complete && !active && "border-border text-muted-foreground"
                  )}
                >
                  {complete ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                </div>
                <span className={cn("hidden truncate text-xs sm:block", active ? "font-medium text-foreground" : "text-muted-foreground")}>
                  {item.title}
                </span>
                {index < STEPS.length - 1 ? <div className={cn("h-px min-w-2 flex-1", complete ? "bg-brand" : "bg-border")} /> : null}
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted-foreground sm:hidden">
          Paso {step + 1} de {STEPS.length}: {STEPS[step].title}
        </p>
      </div>

      <div className={step === 0 ? "space-y-5" : "hidden"}>
        <SectionHeader icon={Building2} title="Datos del negocio" description="Cómo se llama tu concesionario y su identificador dentro de Autiva." />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <HelpLabel htmlFor="setup-name" help="Nombre con el que se conocerá tu concesionario en el ERP y en sus documentos.">Nombre comercial *</HelpLabel>
            <Input id="setup-name" name="name" value={name} onChange={(event) => handleName(event.target.value)} placeholder="Autos del Caribe" />
          </div>
          <div className="grid gap-2">
            {mode === "create" ? (
              <>
                <HelpLabel htmlFor="setup-slug" help="Identificador único del espacio de trabajo en la URL. Se genera desde el nombre comercial.">Identificador URL *</HelpLabel>
                <Input
                  id="setup-slug"
                  name="slug"
                  value={slug}
                  onChange={(event) => {
                    setSlug(slugify(event.target.value));
                    setSlugTouched(true);
                  }}
                  placeholder="autos-del-caribe"
                />
              </>
            ) : (
              <>
                <HelpLabel help="Identificador del espacio creado por el administrador; no se puede cambiar.">Identificador URL</HelpLabel>
                <Input value={slug} disabled />
              </>
            )}
          </div>
          <div className="grid gap-2 md:col-span-2">
            <HelpLabel htmlFor="setup-legal-name" help="Nombre legal registrado ante la DGII. Se usa en facturas y contratos.">Razón social *</HelpLabel>
            <Input id="setup-legal-name" name="legal_name" value={legalName} onChange={(event) => setLegalName(event.target.value)} placeholder="Autos del Caribe SRL" />
          </div>
        </div>
      </div>

      <div className={step === 1 ? "space-y-5" : "hidden"}>
        <SectionHeader icon={FileText} title="Datos fiscales" description="El documento del emisor es obligatorio para poder facturar." />
        <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
          <div className="grid gap-2">
            <HelpLabel help="Selecciona si el concesionario se identifica fiscalmente con RNC o con cédula.">Tipo de documento</HelpLabel>
            <Select
              name="issuer_document_type"
              value={docType}
              onValueChange={(value) => {
                setDocType(value as "rnc" | "cedula");
                setIssuerDocument("");
              }}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="rnc">RNC</SelectItem>
                <SelectItem value="cedula">Cédula</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-2">
            <HelpLabel
              htmlFor="setup-document"
              help={docType === "rnc" ? "RNC de 9 dígitos del concesionario." : "Cédula dominicana de 11 dígitos del emisor."}
              href={docType === "rnc" ? REFERENCE_LINKS.rnc : REFERENCE_LINKS.cedula}
              linkLabel={`Consultar ${docType === "rnc" ? "RNC" : "cédula"} en DGII`}
            >
              {docType === "rnc" ? "Número de RNC *" : "Número de cédula *"}
            </HelpLabel>
            <Input
              id="setup-document"
              name="issuer_document"
              value={issuerDocument}
              onChange={(event) => setIssuerDocument(event.target.value)}
              placeholder={docType === "rnc" ? "130-12345-6" : "001-0000000-0"}
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Validamos el documento offline con el algoritmo de la DGII; no se consulta ninguna API externa.</p>
      </div>

      <div className={step === 2 ? "space-y-5" : "hidden"}>
        <SectionHeader icon={MapPin} title="Contacto y ubicación" description="Datos que aparecerán en tus documentos y comunicaciones." />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <HelpLabel htmlFor="setup-phone" help="Teléfono principal del concesionario. Puedes separar varios con /.">Teléfono *</HelpLabel>
            <Input id="setup-phone" name="phone" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="809-555-0100" />
          </div>
          <div className="grid gap-2">
            <HelpLabel htmlFor="setup-email" help="Correo oficial del concesionario para comunicaciones y documentos.">Correo oficial *</HelpLabel>
            <Input id="setup-email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="contacto@autosdelcaribe.com" />
          </div>
          <div className="grid gap-2 md:col-span-2">
            <HelpLabel htmlFor="setup-address" help="Dirección física o fiscal del concesionario.">Dirección *</HelpLabel>
            <Input id="setup-address" name="address" value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Av. 27 de Febrero #45, Santo Domingo" />
          </div>
        </div>
      </div>

      <div className={step === 3 ? "space-y-5" : "hidden"}>
        <SectionHeader icon={Palette} title="Marca y confirmación" description="Personaliza la marca y revisa los datos antes de terminar." />
        <div className="grid gap-4 md:grid-cols-[auto_1fr] md:items-center">
          <div className="flex items-center gap-4">
            {logoPreview ? (
              <div className="relative h-20 w-20 overflow-hidden rounded-lg border bg-muted p-1">
                <Image src={logoPreview} alt="Logo del concesionario" fill unoptimized className="object-contain" />
                <button type="button" onClick={removeLogo} className="absolute right-1 top-1 z-10 rounded-full bg-black/60 p-1 text-white hover:bg-black" title="Quitar logo">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ) : (
              <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed text-muted-foreground">
                <Upload className="h-6 w-6" />
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="setup-logo" className="inline-flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium hover:bg-muted">
                <Upload className="h-4 w-4" />
                {logoPreview ? "Cambiar logo" : "Subir logo"}
              </label>
              <input id="setup-logo" type="file" name="logo" accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={handleLogo} className="hidden" />
              <p className="text-xs text-muted-foreground">Opcional. PNG, SVG, WEBP o JPG.</p>
              {logoName ? <p className="text-xs text-muted-foreground">{logoName}</p> : null}
            </div>
          </div>
          <div className="min-w-0">
            <p className="mb-2 text-sm font-medium">Color del sistema</p>
            <ThemeSelector value={themeColor} onChange={setThemeColor} />
          </div>
        </div>

        <div className="rounded-lg border bg-muted/30 p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Revisa tus datos</h3>
            <span className="text-xs text-muted-foreground">Puedes volver a cualquier paso.</span>
          </div>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <SummaryRow label="Nombre comercial" value={name} onEdit={() => setStep(0)} />
            <SummaryRow label="Razón social" value={legalName} onEdit={() => setStep(0)} />
            <SummaryRow label={docType === "rnc" ? "RNC" : "Cédula"} value={formattedDocument} onEdit={() => setStep(1)} />
            <SummaryRow label="Teléfono" value={phone} onEdit={() => setStep(2)} />
            <SummaryRow label="Correo" value={email} onEdit={() => setStep(2)} />
            <SummaryRow label="Dirección" value={address} onEdit={() => setStep(2)} />
            <SummaryRow label="Color" value={themeColor} onEdit={() => setStep(3)} />
          </dl>
        </div>
      </div>

      {(stepError || state.error) ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive">{stepError ?? state.error}</p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
        <Button type="button" variant="outline" onClick={goBack} disabled={step === 0 || pending}>
          <ChevronLeft />
          Atrás
        </Button>
        {step < 3 ? (
          <Button key="next" type="button" onClick={(event) => { event.preventDefault(); goNext(); }} disabled={pending}>
            Siguiente
            <ChevronRight />
          </Button>
        ) : (
          <Button key="submit" type="submit" disabled={pending || !canSubmit}>
            {pending ? "Guardando…" : mode === "create" ? "Crear concesionario" : "Finalizar configuración"}
          </Button>
        )}
      </div>
    </form>
  );
}

function SummaryRow({ label, value, onEdit }: { label: string; value: string; onEdit: () => void }) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-2 border-b border-border/60 pb-2 last:border-0">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="truncate font-medium">{value || "-"}</dd>
      </div>
      <button type="button" onClick={onEdit} className="shrink-0 text-xs text-brand hover:underline">Editar</button>
    </div>
  );
}
