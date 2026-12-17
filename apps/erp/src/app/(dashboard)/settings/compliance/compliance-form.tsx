"use client";

import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Input, Label } from "@autiva/ui/components";
import { useToastAction } from "@/lib/use-toast-action";
import {
  COMPANY_FIELD_KEYS,
  CUSTOM_FACTOR_COUNT,
  INDIVIDUAL_FIELD_KEYS,
  KYC_FIELD_LABELS,
  customFactorKey,
  type ComplianceConfig
} from "@/lib/kyc";
import type { OfficerCandidate } from "@/lib/compliance-officer-data";
import { saveComplianceSettingsAction } from "./actions";

const ROLE_LABELS: Record<string, string> = { owner: "Dueño", admin: "Administrador", manager: "Gerente", finance: "Finanzas" };

export function ComplianceForm({ config, officerCandidates }: { config: ComplianceConfig; officerCandidates: OfficerCandidate[] }) {
  const { submit, pending } = useToastAction(saveComplianceSettingsAction);
  const individual = new Set<string>(config.requiredIndividual);
  const company = new Set<string>(config.requiredCompany);
  const builtIn = config.riskFactors.filter((factor) => !factor.custom);

  return (
    <form action={submit} className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Oficial de cumplimiento</CardTitle>
          <CardDescription>
            Persona responsable de vigilar el programa de prevención y de enlazar con la UAF y la DGII (Norma 02-2018, art. 10 a 17).
            En un concesionario con ingresos brutos anuales menores de RD$300 millones puede ser el dueño o el administrador general.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="officer_profile_id">Usuario que ejerce de oficial en el sistema</Label>
            <select
              id="officer_profile_id"
              name="officer_profile_id"
              defaultValue={config.officerProfileId ?? ""}
              className="flex h-9 w-full rounded-md border bg-background px-2 text-sm md:max-w-md"
            >
              <option value="">El dueño y el administrador</option>
              {officerCandidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.fullName} ({ROLE_LABELS[candidate.role] ?? candidate.role})
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              La persona elegida recibe los avisos de cumplimiento (también por correo) y lee y decide los casos de operaciones sospechosas, igual que el dueño y el
              administrador, que siguen viéndolos. Nadie más los ve (art. 39). Solo pueden ser oficial los usuarios activos con rol de dueño, administrador, gerente o finanzas.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="officer_name">Nombre</Label>
            <Input id="officer_name" name="officer_name" defaultValue={config.officerName ?? ""} maxLength={120} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="officer_position">Cargo</Label>
            <Input id="officer_position" name="officer_position" defaultValue={config.officerPosition ?? ""} maxLength={120} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="officer_email">Correo</Label>
            <Input id="officer_email" name="officer_email" type="email" defaultValue={config.officerEmail ?? ""} maxLength={160} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="officer_phone">Teléfono</Label>
            <Input id="officer_phone" name="officer_phone" defaultValue={config.officerPhone ?? ""} maxLength={40} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="officer_uaf_registered_on">Fecha de registro en la UAF</Label>
            <Input id="officer_uaf_registered_on" name="officer_uaf_registered_on" type="date" defaultValue={config.officerUafRegisteredOn ?? ""} />
            <p className="text-xs text-muted-foreground">Después de registrarlo en la UAF hay 10 días hábiles para informarlo a la DGII.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Umbrales y frecuencia de revisión</CardTitle>
          <CardDescription>Los valores de partida son los de la Norma 02-2018; ajústalos solo si tu programa de cumplimiento lo justifica.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor="cash_report_threshold_usd">Reporte de transacciones en efectivo desde (USD)</Label>
            <Input id="cash_report_threshold_usd" name="cash_report_threshold_usd" inputMode="decimal" defaultValue={String(config.cashReportThresholdUsd)} required />
            <p className="text-xs text-muted-foreground">La Norma fija US$15,000 o su equivalente en pesos (art. 34).</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="reference_exchange_rate">Tipo de cambio de referencia (pesos por US$ 1)</Label>
            <Input id="reference_exchange_rate" name="reference_exchange_rate" inputMode="decimal" defaultValue={config.referenceExchangeRate == null ? "" : String(config.referenceExchangeRate)} placeholder="Opcional" />
            <p className="text-xs text-muted-foreground">Convierte a dólares los cobros en efectivo en pesos que no traen su propio tipo de cambio, para vigilar el umbral de efectivo. Usa la tasa oficial del Banco Central.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="beneficial_owner_threshold_pct">Participación que define al beneficiario final (%)</Label>
            <Input id="beneficial_owner_threshold_pct" name="beneficial_owner_threshold_pct" inputMode="decimal" defaultValue={String(config.beneficialOwnerThresholdPct)} required />
            <p className="text-xs text-muted-foreground">Referencia para identificar a los dueños de una empresa; 20 % es el valor usual.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="review_months_habitual">Revisar clientes habituales cada (meses)</Label>
            <Input id="review_months_habitual" name="review_months_habitual" inputMode="numeric" defaultValue={String(config.reviewMonthsHabitual)} required />
            <p className="text-xs text-muted-foreground">Habitual: 2 o más operaciones en 12 meses. La Norma pide cada año.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="review_months_occasional">Revisar clientes ocasionales cada (meses)</Label>
            <Input id="review_months_occasional" name="review_months_occasional" inputMode="numeric" defaultValue={String(config.reviewMonthsOccasional)} required />
            <p className="text-xs text-muted-foreground">La Norma pide cada dos años.</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Matriz de riesgo</CardTitle>
          <CardDescription>
            Cada factor suma puntos al cliente. Con el puntaje se clasifica en riesgo bajo, medio o alto (art. 21) y se define la debida diligencia: simplificada, normal o ampliada.
            Los puntos de partida son una propuesta: los factores que la Norma manda tratar con debida diligencia ampliada suman lo suficiente para dar riesgo alto por sí solos.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="risk_medium_from">Riesgo medio desde (puntos)</Label>
              <Input id="risk_medium_from" name="risk_medium_from" inputMode="numeric" defaultValue={String(config.riskMediumFrom)} required />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="risk_high_from">Riesgo alto desde (puntos)</Label>
              <Input id="risk_high_from" name="risk_high_from" inputMode="numeric" defaultValue={String(config.riskHighFrom)} required />
            </div>
          </div>

          <div className="divide-y rounded-md border">
            {builtIn.map((factor) => (
              <div key={factor.key} className="grid items-center gap-3 p-3 md:grid-cols-[1fr_7rem_auto]">
                <div>
                  <p className="text-sm font-medium">{factor.label}</p>
                  <p className="text-xs text-muted-foreground">
                    {factor.norm} · {factor.source === "auto" ? "se deduce de la ficha" : "se marca a mano"}
                  </p>
                </div>
                <Input name={`factor_points_${factor.key}`} aria-label={`Puntos de ${factor.label}`} inputMode="numeric" defaultValue={String(factor.points)} required />
                <div className="flex items-center gap-2">
                  <Checkbox id={`factor_enabled_${factor.key}`} name={`factor_enabled_${factor.key}`} defaultChecked={factor.enabled} />
                  <Label htmlFor={`factor_enabled_${factor.key}`} className="text-sm font-normal">Activo</Label>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3">
            <p className="text-sm font-medium">Factores propios del concesionario</p>
            <p className="text-xs text-muted-foreground">
              Hasta {CUSTOM_FACTOR_COUNT}. Aparecen como casillas en la ficha del cliente. Deja el nombre vacío para quitar uno.
            </p>
            {Array.from({ length: CUSTOM_FACTOR_COUNT }, (_, index) => index + 1).map((slot) => {
              const existing = config.riskFactors.find((factor) => factor.key === customFactorKey(slot));
              return (
                <div key={slot} className="grid items-center gap-3 md:grid-cols-[1fr_7rem_auto]">
                  <Input name={`custom_label_${slot}`} aria-label={`Nombre del factor propio ${slot}`} defaultValue={existing?.label ?? ""} maxLength={80} placeholder="Nombre del factor" />
                  <Input name={`custom_points_${slot}`} aria-label={`Puntos del factor propio ${slot}`} inputMode="numeric" defaultValue={String(existing?.points ?? 20)} />
                  <div className="flex items-center gap-2">
                    <Checkbox id={`custom_enabled_${slot}`} name={`custom_enabled_${slot}`} defaultChecked={existing?.enabled ?? true} />
                    <Label htmlFor={`custom_enabled_${slot}`} className="text-sm font-normal">Activo</Label>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Datos obligatorios de la ficha</CardTitle>
          <CardDescription>
            Elige qué debe tener la ficha para darla por completa. Los valores de partida son los datos mínimos del art. 23 de la Norma más la verificación en las listas de la ONU y el origen de los fondos.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Persona física</legend>
            {INDIVIDUAL_FIELD_KEYS.map((key) => (
              <div key={key} className="flex items-center gap-2">
                <Checkbox id={`required_individual_${key}`} name="required_individual" value={key} defaultChecked={individual.has(key)} />
                <Label htmlFor={`required_individual_${key}`} className="text-sm font-normal">{KYC_FIELD_LABELS[key]}</Label>
              </div>
            ))}
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Persona jurídica (empresa)</legend>
            {COMPANY_FIELD_KEYS.map((key) => (
              <div key={key} className="flex items-center gap-2">
                <Checkbox id={`required_company_${key}`} name="required_company" value={key} defaultChecked={company.has(key)} />
                <Label htmlFor={`required_company_${key}`} className="text-sm font-normal">{KYC_FIELD_LABELS[key]}</Label>
              </div>
            ))}
          </fieldset>
        </CardContent>
      </Card>

      <Button type="submit" disabled={pending}>{pending ? "Guardando…" : "Guardar configuración de cumplimiento"}</Button>
    </form>
  );
}
