import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { decryptPii } from "@autiva/database";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { CustomerAttachmentsSection } from "@/components/customer-attachments-section";
import { requirePermissionKey } from "@/lib/module-access";
import { fmtDate } from "@/lib/format";
import { loadKycContext } from "@/lib/kyc-data";
import { loadKycHistory } from "@/lib/kyc-history-data";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { loadCustomerEnhancedCases } from "@/lib/compliance-alerts-data";
import { DILIGENCE_ITEM_LABELS, diligenceWithCash, ENHANCED_DILIGENCE_CASH_USD, enhancedDiligenceGaps } from "@/lib/enhanced-diligence";
import { canViewModule } from "@/lib/permissions";
import { fmtMoneyDecimal } from "@/lib/format";
import {
  DILIGENCE_LABELS,
  REVIEW_STATUS_LABELS,
  RISK_LEVEL_LABELS,
  canManageKyc,
  isRiskLevel,
  maskIdentifier,
  reviewStatus,
  todayInSantoDomingo,
  type RiskLevel
} from "@/lib/kyc";
import { KycProfileForm } from "./kyc-profile-form";
import { KycPersonsPanel, type RelatedPersonView, type RemovedPersonView } from "./kyc-persons-panel";
import { KycRiskPanel } from "./kyc-risk-panel";
import { KycHistoryCard } from "./kyc-history-card";

const RISK_VARIANTS: Record<RiskLevel, "success" | "warning" | "destructive"> = {
  low: "success",
  medium: "warning",
  high: "destructive"
};

function safeDecrypt(value: string | null): string {
  if (!value) return "";
  try {
    return decryptPii(value);
  } catch {
    return "";
  }
}

export default async function CustomerKycPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requirePermissionKey("customers.kyc");
  const dealerId = session.profile.dealer_id;
  if (!dealerId) notFound();
  const supabase = await createSupabaseServerClient();
  const context = await loadKycContext(supabase, dealerId, id);
  if (!context) notFound();

  const { customer, config, profile, persons, removedPersons } = context;
  const canManage = canManageKyc(session.profile.role);
  const today = todayInSantoDomingo();
  const status = reviewStatus(profile?.next_review_on, today);
  const level = context.effectiveLevel;
  const overridden = Boolean(profile?.risk_override_level && isRiskLevel(profile.risk_override_level));
  const requiredKeys = customer.is_company ? config.requiredCompany : config.requiredIndividual;
  const manualFactors = config.riskFactors
    .filter((factor) => factor.source === "manual" && factor.enabled)
    .map(({ key, label, norm, points }) => ({ key, label, norm, points }));
  const pepNeedsApproval = context.pepActive && !profile?.pep_approved_at;
  const history = await loadKycHistory(supabase, dealerId, id, {
    factorLabels: Object.fromEntries(config.riskFactors.map((factor) => [factor.key, factor.label]))
  });

  // El efectivo de las ventas lo lee el servicio: solo se muestra a quien puede entrar al panel de cumplimiento.
  const enhancedCases = (await getPermissions()).has("compliance.view")
    ? await loadCustomerEnhancedCases(createSupabaseAdminClient(), dealerId, customer.id, today, config.referenceExchangeRate)
    : [];
  const diligenceGaps = enhancedDiligenceGaps(
    profile
      ? { residenceCountry: profile.residence_country, bankReference: profile.bank_reference, commercialReferences: profile.commercial_references, verificationNotes: profile.verification_notes }
      : null
  );

  const personViews: RelatedPersonView[] = persons.map((person) => ({
    id: person.id,
    role: person.role === "representative" ? "representative" : "beneficial_owner",
    fullName: person.full_name,
    idType: person.id_type,
    idMasked: maskIdentifier(safeDecrypt(person.id_enc)),
    nationality: person.nationality,
    position: person.position,
    ownershipPct: person.ownership_pct === null ? null : Number(person.ownership_pct),
    isPep: person.is_pep
  }));

  const removedViews: RemovedPersonView[] = removedPersons.map((person) => ({
    id: person.id,
    role: person.role === "representative" ? "representative" : "beneficial_owner",
    fullName: person.full_name,
    removedAt: person.removed_at ?? "",
    reason: person.removal_reason
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Conozca su Cliente · ${customer.full_name}`}
        description={customer.is_company ? "Persona jurídica" : "Persona física"}
        backHref={`/customers/${customer.id}`}
        backLabel="Volver al cliente"
      />

      <Card>
        <CardHeader><CardTitle>Estado de la ficha</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {profile ? (
              <>
                <Badge variant={RISK_VARIANTS[level]}>{RISK_LEVEL_LABELS[level]}</Badge>
                <Badge variant="outline">{DILIGENCE_LABELS[diligenceWithCash(level, enhancedCases)]}</Badge>
              </>
            ) : (
              <Badge variant="outline">Sin clasificar</Badge>
            )}
            <Badge variant={context.complete ? "success" : "warning"}>{context.complete ? "Ficha completa" : "Ficha incompleta"}</Badge>
            <Badge variant={status === "overdue" ? "destructive" : status === "soon" ? "warning" : "outline"}>{REVIEW_STATUS_LABELS[status]}</Badge>
            {context.pepActive ? <Badge variant="warning">PEP{pepNeedsApproval ? " · falta aprobación" : " · aprobado"}</Badge> : null}
          </div>
          <p className="text-muted-foreground">
            Puntaje de riesgo: {context.risk.score}
            {overridden ? ` (ajustado manualmente a ${RISK_LEVEL_LABELS[level].toLowerCase()}: ${profile?.risk_override_reason})` : ""}
            {context.risk.factors.length ? ` · ${context.risk.factors.map((factor) => `${factor.label} (${factor.points})`).join("; ")}` : " · sin factores de riesgo marcados"}
          </p>
          <p className="text-muted-foreground">
            Última revisión: {profile?.last_reviewed_on ? fmtDate(profile.last_reviewed_on) : "nunca"}
            {profile?.next_review_on ? ` · próxima: ${fmtDate(profile.next_review_on)}` : ""}
          </p>
          {context.gaps.length ? (
            <div>
              <p className="font-medium">Falta para completar la ficha:</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {context.gaps.map((gap) => <li key={gap.key}>{gap.label}</li>)}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {enhancedCases.length > 0 ? (
        <Card className="border-warning/40">
          <CardHeader><CardTitle>Debida diligencia ampliada · efectivo (art. 26 e)</CardTitle></CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-muted-foreground">
              {enhancedCases.some((item) => item.residency === "unknown")
                ? "Este cliente pagó más de " + fmtMoneyDecimal(ENHANCED_DILIGENCE_CASH_USD, "USD") + " en efectivo en un día y su ficha no dice dónde reside. Si no reside en el país, se le aplica la debida diligencia ampliada: registra el país de residencia."
                : "Este cliente no reside en el país y pagó más de " + fmtMoneyDecimal(ENHANCED_DILIGENCE_CASH_USD, "USD") + " en efectivo en un día en una misma operación: se le aplica la debida diligencia ampliada."}
            </p>
            <ul className="list-disc pl-5 text-muted-foreground">
              {enhancedCases.slice(0, 5).map((item) => (
                <li key={`${item.act.actKey}-${item.act.date}`}>
                  {fmtDate(item.act.date)} · orden {item.act.orderNo} · {fmtMoneyDecimal(item.act.usd, "USD")} en efectivo
                </li>
              ))}
              {enhancedCases.length > 5 ? <li>y {enhancedCases.length - 5} más</li> : null}
            </ul>
            <div>
              <p className="font-medium">Lo que pide la debida diligencia ampliada (art. 26, párrafo II):</p>
              <ul className="list-disc pl-5 text-muted-foreground">
                {(Object.keys(DILIGENCE_ITEM_LABELS) as (keyof typeof DILIGENCE_ITEM_LABELS)[]).map((key) => {
                  const missing = diligenceGaps.some((gap) => gap.key === key);
                  return <li key={key}>{DILIGENCE_ITEM_LABELS[key]}: {missing ? <strong className="text-foreground">falta</strong> : "registrada"}</li>;
                })}
              </ul>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <KycProfileForm
        customerId={customer.id}
        isCompany={customer.is_company}
        required={requiredKeys}
        canManage={canManage}
        manualFactors={manualFactors}
        activeFlags={profile?.risk_flags ?? []}
        values={{
          nationality: customer.nationality ?? "",
          residenceCountry: profile?.residence_country ?? "",
          occupation: profile?.occupation ?? "",
          mainActivity: profile?.main_activity ?? "",
          companyType: profile?.company_type ?? "",
          registryNumber: profile?.registry_number ?? "",
          registryJurisdiction: profile?.registry_jurisdiction ?? "",
          purpose: profile?.purpose ?? "",
          originOfFunds: profile?.origin_of_funds ?? "",
          bankReference: profile?.bank_reference ?? "",
          commercialReferences: profile?.commercial_references ?? "",
          verificationNotes: profile?.verification_notes ?? "",
          sanctionsCheckedOn: profile?.sanctions_checked_on ?? "",
          idDocType: profile?.id_doc_type ?? "",
          idDocMasked: profile?.id_doc_enc ? maskIdentifier(safeDecrypt(profile.id_doc_enc)) : "",
          isPep: profile?.is_pep ?? false,
          pepPosition: profile?.pep_position ?? ""
        }}
      />

      <KycPersonsPanel
        customerId={customer.id}
        isCompany={customer.is_company}
        persons={personViews}
        removedPersons={removedViews}
        beneficialOwnerThresholdPct={config.beneficialOwnerThresholdPct}
      />

      <CustomerAttachmentsSection customerId={customer.id} role={session.profile.role} />

      <KycRiskPanel
        customerId={customer.id}
        canManage={canManage}
        pepNeedsApproval={pepNeedsApproval}
        overrideLevel={profile?.risk_override_level ?? null}
        overrideReason={profile?.risk_override_reason ?? null}
      />

      <KycHistoryCard entries={history.entries} total={history.total} />
    </div>
  );
}
