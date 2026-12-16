import { createSupabaseServerClient } from "@autiva/database";
import {
  computeRisk,
  configFromRow,
  evaluateKyc,
  isRiskLevel,
  type ComplianceConfig,
  type KycGap,
  type KycSnapshot,
  type RiskLevel,
  type RiskResult
} from "@/lib/kyc";

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

export interface KycProfileRecord {
  id: string;
  id_doc_type: string | null;
  id_doc_enc: string | null;
  residence_country: string | null;
  occupation: string | null;
  main_activity: string | null;
  company_type: string | null;
  registry_number: string | null;
  registry_jurisdiction: string | null;
  purpose: string | null;
  origin_of_funds: string | null;
  bank_reference: string | null;
  commercial_references: string | null;
  verification_notes: string | null;
  sanctions_checked_on: string | null;
  is_pep: boolean;
  pep_position: string | null;
  pep_approved_by: string | null;
  pep_approved_at: string | null;
  risk_flags: string[];
  risk_score: number;
  risk_level: string;
  risk_override_level: string | null;
  risk_override_reason: string | null;
  last_reviewed_on: string | null;
  next_review_on: string | null;
}

export interface RelatedPersonRecord {
  id: string;
  role: string;
  full_name: string;
  id_type: string;
  id_enc: string | null;
  nationality: string | null;
  position: string | null;
  ownership_pct: number | null;
  is_pep: boolean;
  notes: string | null;
  /** Persona retirada de la ficha: se conserva 10 años y ya no cuenta para la evaluación (Norma 02-2018, art. 33). */
  removed_at: string | null;
  removal_reason: string | null;
}

const PROFILE_COLUMNS =
  "id, id_doc_type, id_doc_enc, residence_country, occupation, main_activity, company_type, registry_number, registry_jurisdiction, purpose, origin_of_funds, bank_reference, commercial_references, verification_notes, sanctions_checked_on, is_pep, pep_position, pep_approved_by, pep_approved_at, risk_flags, risk_score, risk_level, risk_override_level, risk_override_reason, last_reviewed_on, next_review_on";

const PERSON_COLUMNS = "id, role, full_name, id_type, id_enc, nationality, position, ownership_pct, is_pep, notes, removed_at, removal_reason";

export async function loadComplianceConfig(supabase: SupabaseClient, dealerId: string): Promise<ComplianceConfig> {
  const { data, error } = await supabase.from("dealer_compliance_settings").select("*").eq("dealer_id", dealerId).maybeSingle();
  if (error) throw new Error("No se pudo cargar la configuración de cumplimiento.");
  return configFromRow(data);
}

export interface KycContext {
  customer: {
    id: string;
    full_name: string;
    is_company: boolean;
    nationality: string | null;
    address: string | null;
    phone: string | null;
    cedula_enc: string | null;
    rnc_enc: string | null;
  };
  config: ComplianceConfig;
  profile: KycProfileRecord | null;
  persons: RelatedPersonRecord[];
  /** Representantes y beneficiarios finales retirados de la ficha, solo para consulta. */
  removedPersons: RelatedPersonRecord[];
  attachmentKinds: string[];
  snapshot: KycSnapshot;
  gaps: KycGap[];
  complete: boolean;
  /** Algún dato de la ficha o de sus representantes y beneficiarios finales indica una persona expuesta políticamente. */
  pepActive: boolean;
  risk: RiskResult;
  effectiveLevel: RiskLevel;
}

/** Reúne todo lo que la ficha necesita. Devuelve null si el cliente no existe en el concesionario. */
export async function loadKycContext(supabase: SupabaseClient, dealerId: string, customerId: string): Promise<KycContext | null> {
  const { data: customer, error } = await supabase
    .from("customers")
    .select("id, full_name, is_company, nationality, address, phone, cedula_enc, rnc_enc")
    .eq("id", customerId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error) throw new Error("No se pudo cargar el cliente.");
  if (!customer) return null;

  const [config, profileResult, personsResult, attachmentsResult] = await Promise.all([
    loadComplianceConfig(supabase, dealerId),
    supabase.from("customer_kyc_profiles").select(PROFILE_COLUMNS).eq("dealer_id", dealerId).eq("customer_id", customerId).maybeSingle(),
    supabase.from("customer_related_persons").select(PERSON_COLUMNS).eq("dealer_id", dealerId).eq("customer_id", customerId).order("created_at"),
    supabase.from("customer_attachments").select("kind").eq("dealer_id", dealerId).eq("customer_id", customerId).is("removed_at", null)
  ]);
  if (profileResult.error || personsResult.error || attachmentsResult.error) {
    throw new Error("No se pudo cargar la ficha de Conozca su Cliente.");
  }

  const profile = profileResult.data as KycProfileRecord | null;
  const allPersons = (personsResult.data ?? []) as RelatedPersonRecord[];
  const persons = allPersons.filter((person) => person.removed_at === null);
  const removedPersons = allPersons.filter((person) => person.removed_at !== null);
  const attachmentKinds = [...new Set((attachmentsResult.data ?? []).map((row) => row.kind))];

  const snapshot: KycSnapshot = {
    isCompany: customer.is_company,
    nationality: customer.nationality,
    address: customer.address,
    phone: customer.phone,
    hasCedula: Boolean(customer.cedula_enc),
    hasRnc: Boolean(customer.rnc_enc),
    profile: profile
      ? {
          hasIdDoc: Boolean(profile.id_doc_enc),
          residenceCountry: profile.residence_country,
          occupation: profile.occupation,
          mainActivity: profile.main_activity,
          companyType: profile.company_type,
          registryNumber: profile.registry_number,
          purpose: profile.purpose,
          originOfFunds: profile.origin_of_funds,
          sanctionsCheckedOn: profile.sanctions_checked_on
        }
      : null,
    representativeCount: persons.filter((person) => person.role === "representative").length,
    beneficialOwnerCount: persons.filter((person) => person.role === "beneficial_owner").length,
    attachmentKinds
  };

  const { complete, missing } = evaluateKyc(snapshot, config);
  const pepActive = Boolean(profile?.is_pep) || persons.some((person) => person.is_pep);
  const risk = computeRisk(
    { isPep: pepActive, residenceCountry: profile?.residence_country ?? null, flags: profile?.risk_flags ?? [] },
    config
  );
  const override = profile?.risk_override_level && isRiskLevel(profile.risk_override_level) ? profile.risk_override_level : null;

  return {
    customer,
    config,
    profile,
    persons,
    removedPersons,
    attachmentKinds,
    snapshot,
    gaps: missing,
    complete,
    pepActive,
    risk,
    effectiveLevel: override ?? risk.level
  };
}
