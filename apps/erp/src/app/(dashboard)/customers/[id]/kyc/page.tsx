import { notFound } from "next/navigation";
import { decryptPii } from "@autiva/database";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { CustomerAttachmentsSection } from "@/components/customer-attachments-section";
import { requireModuleEdit } from "@/lib/module-access";
import { fmtDate } from "@/lib/format";
import { loadKycContext } from "@/lib/kyc-data";
import {
  DILIGENCE_LABELS,
  REVIEW_STATUS_LABELS,
  RISK_LEVEL_LABELS,
  canManageKyc,
  diligenceFor,
  isRiskLevel,
  maskIdentifier,
  reviewStatus,
  todayInSantoDomingo,
  type RiskLevel
} from "@/lib/kyc";
import { KycProfileForm } from "./kyc-profile-form";
import { KycPersonsPanel, type RelatedPersonView, type RemovedPersonView } from "./kyc-persons-panel";
import { KycRiskPanel } from "./kyc-risk-panel";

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
  const session = await requireModuleEdit("customers");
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
                <Badge variant="outline">{DILIGENCE_LABELS[diligenceFor(level)]}</Badge>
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
    </div>
  );
}
