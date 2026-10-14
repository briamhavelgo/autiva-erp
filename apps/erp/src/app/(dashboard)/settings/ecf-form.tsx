"use client";

import { useState } from "react";
import { Badge, Button, Card, CardContent, Checkbox, Input, Label } from "@autiva/ui/components";
import { FileKey2, Upload } from "lucide-react";
import { useToastAction } from "@/lib/use-toast-action";
import { HelpLabel } from "@/components/help-label";
import { updateEcfCertAction } from "./actions";

export type EcfCertMeta = {
  subject?: string;
  issuer?: string;
  valid_from?: string;
  valid_to?: string;
  serial_number?: string;
  uploaded_at?: string;
};

export function EcfForm({ enabled, meta, hasCert }: { enabled: boolean; meta: EcfCertMeta | null; hasCert: boolean }) {
  const { submit, pending } = useToastAction(updateEcfCertAction);
  const [fileName, setFileName] = useState("");
  const validTo = meta?.valid_to ? new Date(meta.valid_to) : null;
  const expired = validTo ? validTo.getTime() < Date.now() : false;

  return (
    <form action={submit} className="space-y-6">
      <Card>
        <CardContent className="pt-6 space-y-6">
          <div className="flex items-center gap-2 border-b pb-3">
            <FileKey2 className="h-5 w-5 text-brand" />
            <h3 className="font-semibold text-base">Facturación Electrónica (e-CF)</h3>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-sm">
            {enabled ? <Badge variant="success">e-CF habilitado</Badge> : <Badge variant="secondary">e-CF deshabilitado</Badge>}
            {hasCert ? <Badge variant="info">Certificado registrado</Badge> : <Badge variant="warning">Sin certificado</Badge>}
            {expired ? <Badge variant="destructive">Certificado vencido</Badge> : null}
          </div>

          {hasCert && meta?.subject ? (
            <div className="rounded-lg border bg-muted/40 p-4 text-sm space-y-1">
              <p><span className="font-medium">Titular:</span> {meta.subject}</p>
              {validTo ? (
                <p>
                  <span className="font-medium">Vence:</span> {validTo.toLocaleDateString("es-DO")}
                  {expired ? <span className="text-destructive"> — sube un certificado vigente para emitir e-CF</span> : null}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <HelpLabel htmlFor="ecf-cert" help="Certificado de firma digital DigiFirma en formato PKCS#12 (.p12) emitido a nombre de la empresa.">Certificado .p12</HelpLabel>
              <label htmlFor="ecf-cert" className="flex h-10 cursor-pointer items-center gap-2 rounded-md border border-dashed px-3 text-sm text-muted-foreground hover:border-brand hover:bg-brand/5 transition-colors">
                <Upload className="h-4 w-4" />
                <span className="truncate">{fileName || (hasCert ? "Reemplazar certificado…" : "Seleccionar archivo .p12")}</span>
              </label>
              <input
                id="ecf-cert"
                name="ecf_cert"
                type="file"
                accept=".p12,application/x-pkcs12"
                className="hidden"
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")}
              />
            </div>
            <div className="grid gap-2">
              <HelpLabel htmlFor="ecf-cert-pass" help="Contraseña de exportación del certificado .p12. Se guarda cifrada y nunca se muestra de nuevo.">Passphrase del certificado</HelpLabel>
              <Input id="ecf-cert-pass" name="ecf_cert_pass" type="password" autoComplete="new-password" placeholder="••••••••" />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* key: los form actions resetean inputs no controlados a su valor de montaje; al remontar
                cuando cambia el estado guardado, el checkbox queda siempre alineado con la BD. */}
            <Checkbox key={String(enabled)} id="ecf-enabled" name="ecf_enabled" defaultChecked={enabled} />
            <Label htmlFor="ecf-enabled" className="text-sm font-normal">
              Habilitar emisión de e-CF. Las facturas nuevas se transmitirán a la DGII con este certificado.
            </Label>
          </div>

          <p className="text-xs text-muted-foreground">
            Si deshabilitas e-CF, el sistema vuelve a emitir comprobantes tradicionales (B01/B02). El certificado guardado se conserva cifrado.
          </p>
        </CardContent>
      </Card>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? "Guardando..." : "Guardar Configuración e-CF"}
      </Button>
    </form>
  );
}
