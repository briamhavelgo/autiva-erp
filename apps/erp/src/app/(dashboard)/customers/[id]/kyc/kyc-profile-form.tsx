"use client";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Input, Label, Textarea } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import { ID_DOC_TYPE_LABELS, type KycFieldKey } from "@/lib/kyc";
import { saveKycProfileAction } from "../../kyc-actions";

export interface KycProfileValues {
  nationality: string;
  residenceCountry: string;
  occupation: string;
  mainActivity: string;
  companyType: string;
  registryNumber: string;
  registryJurisdiction: string;
  purpose: string;
  originOfFunds: string;
  bankReference: string;
  commercialReferences: string;
  verificationNotes: string;
  sanctionsCheckedOn: string;
  idDocType: string;
  idDocMasked: string;
  isPep: boolean;
  pepPosition: string;
}

export interface ManualFactor {
  key: string;
  label: string;
  norm: string;
  points: number;
}

const COMMON_COUNTRIES = ["DO", "US", "ES", "HT", "VE", "CO", "PR", "IT", "FR", "CA", "MX", "PA", "BR", "AR", "DE", "GB", "CN"];

const selectClass = "flex h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function FieldLabel({ htmlFor, text, field, required }: { htmlFor: string; text: string; field?: KycFieldKey; required: ReadonlySet<string> }) {
  const isRequired = field ? required.has(field) : false;
  return (
    <Label htmlFor={htmlFor}>
      {text}
      {isRequired ? <span className="text-destructive"> *</span> : null}
    </Label>
  );
}

export function KycProfileForm({
  customerId,
  isCompany,
  values,
  required,
  canManage,
  manualFactors,
  activeFlags
}: {
  customerId: string;
  isCompany: boolean;
  values: KycProfileValues;
  required: readonly string[];
  canManage: boolean;
  manualFactors: ManualFactor[];
  activeFlags: readonly string[];
}) {
  const { submit, pending } = useToastAction(saveKycProfileAction);
  const requiredSet = new Set(required);
  const flagSet = new Set(activeFlags);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Datos de debida diligencia</CardTitle>
        <CardDescription>
          Los campos con <span className="text-destructive">*</span> son obligatorios según la configuración de cumplimiento del concesionario.
          Puedes guardar la ficha incompleta y terminarla después.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={submit} className="space-y-6">
          <input type="hidden" name="customer_id" value={customerId} />
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <FieldLabel htmlFor="nationality" text="Nacionalidad" field="nationality" required={requiredSet} />
              <Input id="nationality" name="nationality" defaultValue={values.nationality} placeholder="Dominicana" />
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="residence_country" text="País de residencia (2 letras)" field="residence_country" required={requiredSet} />
              <Input id="residence_country" name="residence_country" defaultValue={values.residenceCountry} maxLength={2} placeholder="DO" list="kyc-countries" className="uppercase" />
              <datalist id="kyc-countries">
                {COMMON_COUNTRIES.map((code) => <option key={code} value={code} />)}
              </datalist>
            </div>

            {isCompany ? (
              <>
                <div className="grid gap-2">
                  <FieldLabel htmlFor="company_type" text="Tipo de persona jurídica" field="company_type" required={requiredSet} />
                  <Input id="company_type" name="company_type" defaultValue={values.companyType} placeholder="SRL, SA, EIRL…" />
                </div>
                <div className="grid gap-2">
                  <FieldLabel htmlFor="main_activity" text="Actividad principal" field="main_activity" required={requiredSet} />
                  <Input id="main_activity" name="main_activity" defaultValue={values.mainActivity} />
                </div>
                <div className="grid gap-2">
                  <FieldLabel htmlFor="registry_number" text="Registro Mercantil (número)" field="registry" required={requiredSet} />
                  <Input id="registry_number" name="registry_number" defaultValue={values.registryNumber} />
                </div>
                <div className="grid gap-2">
                  <FieldLabel htmlFor="registry_jurisdiction" text="Jurisdicción de inscripción" required={requiredSet} />
                  <Input id="registry_jurisdiction" name="registry_jurisdiction" defaultValue={values.registryJurisdiction} placeholder="Cámara de Comercio de Santo Domingo" />
                </div>
              </>
            ) : (
              <div className="grid gap-2">
                <FieldLabel htmlFor="occupation" text="Profesión u ocupación" field="occupation" required={requiredSet} />
                <Input id="occupation" name="occupation" defaultValue={values.occupation} />
              </div>
            )}

            <div className="grid gap-2">
              <FieldLabel htmlFor="id_doc_type" text="Otro documento de identidad" required={requiredSet} />
              <select id="id_doc_type" name="id_doc_type" defaultValue={values.idDocType} className={selectClass}>
                <option value="">Sin otro documento</option>
                {Object.entries(ID_DOC_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <p className="text-xs text-muted-foreground">Úsalo para el pasaporte de un extranjero. La cédula y el RNC se registran al editar el cliente.</p>
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="id_doc_number" text="Número del documento" required={requiredSet} />
              <Input id="id_doc_number" name="id_doc_number" autoComplete="off" placeholder={values.idDocMasked ? `Guardado ${values.idDocMasked}; escribe uno nuevo para reemplazarlo` : ""} />
              <p className="text-xs text-muted-foreground">Se cifra antes de guardarse.</p>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <FieldLabel htmlFor="origin_of_funds" text="Origen de los fondos" field="origin_of_funds" required={requiredSet} />
              <Textarea id="origin_of_funds" name="origin_of_funds" rows={3} defaultValue={values.originOfFunds} placeholder="Actividad que genera el dinero con el que compra" />
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="purpose" text="Propósito de la relación comercial" field="purpose" required={requiredSet} />
              <Textarea id="purpose" name="purpose" rows={3} defaultValue={values.purpose} placeholder="Qué busca y para qué lo usará" />
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="sanctions_checked_on" text="Fecha de verificación en las listas de la ONU" field="sanctions_check" required={requiredSet} />
              <Input id="sanctions_checked_on" name="sanctions_checked_on" type="date" defaultValue={values.sanctionsCheckedOn} />
              <p className="text-xs text-muted-foreground">Art. 22 d de la Norma: el cliente no debe figurar en las listas del Consejo de Seguridad de la ONU.</p>
            </div>
          </div>

          <div className="rounded-md border p-4">
            <div className="flex items-center gap-2">
              <Checkbox id="is_pep" name="is_pep" defaultChecked={values.isPep} />
              <Label htmlFor="is_pep">Es persona expuesta políticamente (PEP)</Label>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Quien ejerce o ejerció en los últimos 3 años altas funciones públicas, y su cónyuge o familiares hasta el segundo grado. Requiere aprobación de la alta gerencia.
            </p>
            <div className="mt-3 grid gap-2 md:max-w-md">
              <Label htmlFor="pep_position">Cargo o función pública</Label>
              <Input id="pep_position" name="pep_position" defaultValue={values.pepPosition} />
            </div>
          </div>

          <details className="rounded-md border p-4">
            <summary className="cursor-pointer text-sm font-medium">Debida diligencia ampliada (clientes de riesgo alto)</summary>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="bank_reference">Información bancaria</Label>
                <Textarea id="bank_reference" name="bank_reference" rows={2} defaultValue={values.bankReference} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="commercial_references">Referencias comerciales</Label>
                <Textarea id="commercial_references" name="commercial_references" rows={2} defaultValue={values.commercialReferences} />
              </div>
              <div className="grid gap-2 md:col-span-2">
                <Label htmlFor="verification_notes">Evidencia de verificación de lo que informó el cliente</Label>
                <Textarea id="verification_notes" name="verification_notes" rows={2} defaultValue={values.verificationNotes} />
              </div>
            </div>
          </details>

          {canManage && manualFactors.length ? (
            <fieldset className="rounded-md border p-4">
              <legend className="px-1 text-sm font-medium">Factores de riesgo observados</legend>
              <p className="mb-3 text-xs text-muted-foreground">
                Los puntos de cada factor y los niveles se configuran en Configuración, Cumplimiento. El PEP y el no residente se deducen de la ficha.
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                {manualFactors.map((factor) => (
                  <div key={factor.key} className="flex items-start gap-2">
                    <Checkbox id={`flag_${factor.key}`} name="risk_flags" value={factor.key} defaultChecked={flagSet.has(factor.key)} />
                    <Label htmlFor={`flag_${factor.key}`} className="text-sm font-normal">
                      {factor.label}
                      <span className="block text-xs text-muted-foreground">{factor.norm ? `${factor.norm} · ` : ""}{factor.points} puntos</span>
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>
          ) : null}

          <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar ficha"}</Button>
        </form>
      </CardContent>
    </Card>
  );
}

