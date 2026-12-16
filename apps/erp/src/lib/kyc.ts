// «Conozca su Cliente» (KYC) y matriz de riesgo. Lógica pura, sin acceso a la base de datos.
//
// Base normativa: Norma General DGII 02-2018 (compra y venta de vehículos, Ley 155-17).
// - Art. 21: clasificar a los clientes como mínimo en riesgo alto, medio y bajo.
// - Art. 22 a 26: debida diligencia normal, simplificada y ampliada.
// - Art. 23: datos mínimos de personas físicas y jurídicas.
// - Art. 26 y 28: casos de riesgo alto (PEP, jurisdicciones de alto riesgo, estructuras complejas, etc.).
// - Art. 27: actualizar cada año a los clientes habituales y cada dos años a los ocasionales.
//
// La Norma deja a cada sujeto obligado la metodología de la matriz. Los puntos que siguen son una propuesta de
// partida: los factores que la Norma manda tratar con debida diligencia ampliada suman lo suficiente para dar
// riesgo alto por sí solos, y cada concesionario puede ajustarlos en Configuración.

import type { Database, Json } from "@autiva/database";

export type RiskLevel = "low" | "medium" | "high";
export const RISK_LEVELS: readonly RiskLevel[] = ["low", "medium", "high"];

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  low: "Riesgo bajo",
  medium: "Riesgo medio",
  high: "Riesgo alto"
};

export type DiligenceType = "simplified" | "normal" | "enhanced";

export const DILIGENCE_LABELS: Record<DiligenceType, string> = {
  simplified: "Debida diligencia simplificada",
  normal: "Debida diligencia normal",
  enhanced: "Debida diligencia ampliada"
};

export function diligenceFor(level: RiskLevel): DiligenceType {
  if (level === "high") return "enhanced";
  if (level === "medium") return "normal";
  return "simplified";
}

export function isRiskLevel(value: unknown): value is RiskLevel {
  return typeof value === "string" && (RISK_LEVELS as readonly string[]).includes(value);
}

// ------------------------------- campos obligatorios -------------------------------

export const INDIVIDUAL_FIELD_KEYS = [
  "identity_number",
  "nationality",
  "residence_country",
  "address",
  "phone",
  "occupation",
  "support_document",
  "origin_of_funds",
  "purpose",
  "sanctions_check"
] as const;

export const COMPANY_FIELD_KEYS = [
  "company_type",
  "registry",
  "rnc",
  "beneficial_owner",
  "representative",
  "power_of_attorney",
  "address",
  "phone",
  "main_activity",
  "origin_of_funds",
  "purpose",
  "sanctions_check"
] as const;

export type IndividualFieldKey = (typeof INDIVIDUAL_FIELD_KEYS)[number];
export type CompanyFieldKey = (typeof COMPANY_FIELD_KEYS)[number];
export type KycFieldKey = IndividualFieldKey | CompanyFieldKey;

export const KYC_FIELD_LABELS: Record<KycFieldKey, string> = {
  identity_number: "Cédula o pasaporte",
  nationality: "Nacionalidad",
  residence_country: "País de residencia",
  address: "Dirección",
  phone: "Teléfono",
  occupation: "Profesión u ocupación",
  support_document: "Documento que sustente los datos (recibo de servicio)",
  origin_of_funds: "Origen de los fondos",
  purpose: "Propósito de la relación comercial",
  sanctions_check: "Verificación en las listas del Consejo de Seguridad de la ONU",
  company_type: "Tipo de persona jurídica",
  registry: "Registro Mercantil",
  rnc: "RNC",
  beneficial_owner: "Beneficiario final",
  representative: "Representante de la empresa",
  power_of_attorney: "Poder de representación",
  main_activity: "Actividad principal"
};

// Campos que la Norma pide como mínimo (art. 23) más los del art. 22 d) y 5 g). «Propósito» y «representante» quedan
// opcionales: la Norma los pide «cuando corresponda».
export const DEFAULT_REQUIRED_INDIVIDUAL: readonly IndividualFieldKey[] = [
  "identity_number",
  "nationality",
  "residence_country",
  "address",
  "phone",
  "occupation",
  "support_document",
  "origin_of_funds",
  "sanctions_check"
];

export const DEFAULT_REQUIRED_COMPANY: readonly CompanyFieldKey[] = [
  "company_type",
  "registry",
  "rnc",
  "beneficial_owner",
  "power_of_attorney",
  "address",
  "phone",
  "main_activity",
  "origin_of_funds",
  "sanctions_check"
];

export function isIndividualFieldKey(value: unknown): value is IndividualFieldKey {
  return typeof value === "string" && (INDIVIDUAL_FIELD_KEYS as readonly string[]).includes(value);
}

export function isCompanyFieldKey(value: unknown): value is CompanyFieldKey {
  return typeof value === "string" && (COMPANY_FIELD_KEYS as readonly string[]).includes(value);
}

// ------------------------------- factores de riesgo -------------------------------

export interface RiskFactor {
  key: string;
  label: string;
  /** Referencia de la Norma, solo para mostrar. Vacía en los factores propios del concesionario. */
  norm: string;
  points: number;
  enabled: boolean;
  /** «auto» se deduce de los datos de la ficha; «manual» lo marca quien revisa al cliente. */
  source: "auto" | "manual";
  custom: boolean;
}

export const MAX_RISK_POINTS = 100;
export const CUSTOM_FACTOR_COUNT = 3;

export const BUILT_IN_RISK_FACTORS: readonly RiskFactor[] = [
  { key: "pep", label: "Persona expuesta políticamente (PEP)", norm: "Art. 26 d y 28", points: 60, enabled: true, source: "auto", custom: false },
  { key: "non_resident", label: "No residente en la República Dominicana", norm: "Art. 26 e", points: 20, enabled: true, source: "auto", custom: false },
  { key: "high_risk_country", label: "País o jurisdicción de alto riesgo", norm: "Art. 26 b", points: 60, enabled: true, source: "manual", custom: false },
  { key: "complex_structure", label: "Estructura accionaria inusual o muy compleja", norm: "Art. 26 f", points: 60, enabled: true, source: "manual", custom: false },
  { key: "shell_company", label: "Sociedad sin actividad económica real (de carpeta)", norm: "Art. 26 c", points: 60, enabled: true, source: "manual", custom: false },
  { key: "previous_ros", label: "Cliente con un reporte de operación sospechosa previo", norm: "Art. 26 g", points: 60, enabled: true, source: "manual", custom: false },
  { key: "negative_public_info", label: "Información pública negativa (lavado de activos o delitos precedentes)", norm: "Art. 38 i", points: 60, enabled: true, source: "manual", custom: false },
  { key: "third_party", label: "Compra a nombre de un tercero que desconoce la operación", norm: "Art. 38 d", points: 30, enabled: true, source: "manual", custom: false },
  { key: "remote_channel", label: "Relación sin contacto cara a cara", norm: "Art. 3 a", points: 20, enabled: true, source: "manual", custom: false },
  { key: "nonprofit_entity", label: "Organización sin fines de lucro, fundación o cooperativa", norm: "Art. 38 e", points: 20, enabled: true, source: "manual", custom: false }
];

export function customFactorKey(slot: number): string {
  return `custom_${slot}`;
}

export function isCustomFactorKey(key: string): boolean {
  return /^custom_[1-9]$/.test(key) && Number(key.slice(7)) <= CUSTOM_FACTOR_COUNT;
}

// ------------------------------- configuración por concesionario -------------------------------

export interface ComplianceConfig {
  officerName: string | null;
  officerPosition: string | null;
  officerEmail: string | null;
  officerPhone: string | null;
  officerUafRegisteredOn: string | null;
  /** Usuario designado como oficial. Sin designación ejercen el dueño y el administrador. */
  officerProfileId: string | null;
  cashReportThresholdUsd: number;
  /** Pesos por dólar para convertir pagos en efectivo en pesos que no traen su propio tipo de cambio. */
  referenceExchangeRate: number | null;
  beneficialOwnerThresholdPct: number;
  reviewMonthsHabitual: number;
  reviewMonthsOccasional: number;
  riskMediumFrom: number;
  riskHighFrom: number;
  requiredIndividual: IndividualFieldKey[];
  requiredCompany: CompanyFieldKey[];
  riskFactors: RiskFactor[];
}

export type ComplianceSettingsRow = Database["public"]["Tables"]["dealer_compliance_settings"]["Row"];

export function defaultComplianceConfig(): ComplianceConfig {
  return {
    officerName: null,
    officerPosition: null,
    officerEmail: null,
    officerPhone: null,
    officerUafRegisteredOn: null,
    officerProfileId: null,
    cashReportThresholdUsd: 15000,
    referenceExchangeRate: null,
    beneficialOwnerThresholdPct: 20,
    reviewMonthsHabitual: 12,
    reviewMonthsOccasional: 24,
    riskMediumFrom: 30,
    riskHighFrom: 60,
    requiredIndividual: [...DEFAULT_REQUIRED_INDIVIDUAL],
    requiredCompany: [...DEFAULT_REQUIRED_COMPANY],
    riskFactors: BUILT_IN_RISK_FACTORS.map((factor) => ({ ...factor }))
  };
}

function clampPoints(value: unknown, fallback: number): number {
  const points = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(points)) return fallback;
  return Math.min(MAX_RISK_POINTS, Math.max(0, Math.round(points)));
}

/** Aplica sobre los factores por defecto las diferencias guardadas por el concesionario. */
export function mergeRiskFactors(stored: Json | null | undefined): RiskFactor[] {
  const overrides = new Map<string, { points?: unknown; enabled?: unknown; label?: unknown }>();
  if (Array.isArray(stored)) {
    for (const entry of stored) {
      if (entry && typeof entry === "object" && !Array.isArray(entry) && typeof entry.key === "string") {
        overrides.set(entry.key, entry);
      }
    }
  }

  const factors = BUILT_IN_RISK_FACTORS.map((factor) => {
    const override = overrides.get(factor.key);
    return {
      ...factor,
      points: override ? clampPoints(override.points, factor.points) : factor.points,
      enabled: override && typeof override.enabled === "boolean" ? override.enabled : factor.enabled
    };
  });

  for (let slot = 1; slot <= CUSTOM_FACTOR_COUNT; slot += 1) {
    const key = customFactorKey(slot);
    const override = overrides.get(key);
    const label = override && typeof override.label === "string" ? override.label.trim() : "";
    if (!label) continue;
    factors.push({
      key,
      label,
      norm: "",
      points: clampPoints(override?.points, 20),
      enabled: override && typeof override.enabled === "boolean" ? override.enabled : true,
      source: "manual",
      custom: true
    });
  }
  return factors;
}

export function configFromRow(row: ComplianceSettingsRow | null | undefined): ComplianceConfig {
  const base = defaultComplianceConfig();
  if (!row) return base;
  return {
    officerName: row.officer_name,
    officerPosition: row.officer_position,
    officerEmail: row.officer_email,
    officerPhone: row.officer_phone,
    officerUafRegisteredOn: row.officer_uaf_registered_on,
    officerProfileId: row.officer_profile_id,
    cashReportThresholdUsd: Number(row.cash_report_threshold_usd),
    referenceExchangeRate: row.reference_exchange_rate == null ? null : Number(row.reference_exchange_rate),
    beneficialOwnerThresholdPct: Number(row.beneficial_owner_threshold_pct),
    reviewMonthsHabitual: row.review_months_habitual,
    reviewMonthsOccasional: row.review_months_occasional,
    riskMediumFrom: row.risk_medium_from,
    riskHighFrom: row.risk_high_from,
    requiredIndividual: row.required_fields_individual
      ? row.required_fields_individual.filter(isIndividualFieldKey)
      : base.requiredIndividual,
    requiredCompany: row.required_fields_company
      ? row.required_fields_company.filter(isCompanyFieldKey)
      : base.requiredCompany,
    riskFactors: mergeRiskFactors(row.risk_factors)
  };
}

/** Diferencias frente a los factores por defecto, listas para guardar en `risk_factors`. */
export function riskFactorsToStored(factors: readonly RiskFactor[]): Json {
  const stored: Json[] = [];
  for (const factor of factors) {
    if (factor.custom) {
      stored.push({ key: factor.key, label: factor.label, points: factor.points, enabled: factor.enabled });
      continue;
    }
    const base = BUILT_IN_RISK_FACTORS.find((item) => item.key === factor.key);
    if (base && (base.points !== factor.points || base.enabled !== factor.enabled)) {
      stored.push({ key: factor.key, points: factor.points, enabled: factor.enabled });
    }
  }
  return stored;
}

// ------------------------------- riesgo del cliente -------------------------------

export interface RiskInput {
  /** El cliente o alguno de sus representantes o beneficiarios finales es PEP (art. 28, párrafo III). */
  isPep: boolean;
  residenceCountry: string | null;
  flags: readonly string[];
}

export interface RiskResult {
  score: number;
  level: RiskLevel;
  /** Factores que suman, con sus puntos. */
  factors: { key: string; label: string; points: number }[];
}

export const HOME_COUNTRY = "DO";

export function levelForScore(score: number, config: Pick<ComplianceConfig, "riskMediumFrom" | "riskHighFrom">): RiskLevel {
  if (score >= config.riskHighFrom) return "high";
  if (score >= config.riskMediumFrom) return "medium";
  return "low";
}

export function computeRisk(input: RiskInput, config: ComplianceConfig): RiskResult {
  const active: RiskResult["factors"] = [];
  const flagged = new Set(input.flags);
  for (const factor of config.riskFactors) {
    if (!factor.enabled) continue;
    let applies = false;
    if (factor.key === "pep") applies = input.isPep;
    else if (factor.key === "non_resident") applies = Boolean(input.residenceCountry) && input.residenceCountry !== HOME_COUNTRY;
    else applies = flagged.has(factor.key);
    if (applies && factor.points > 0) active.push({ key: factor.key, label: factor.label, points: factor.points });
  }
  const score = active.reduce((sum, factor) => sum + factor.points, 0);
  return { score, level: levelForScore(score, config), factors: active };
}

export function effectiveRiskLevel(computed: RiskLevel, override: RiskLevel | null | undefined): RiskLevel {
  return override ?? computed;
}

/** Claves de factores manuales que existen en la configuración (descarta claves viejas o desactivadas). */
export function manualFactorKeys(config: ComplianceConfig): string[] {
  return config.riskFactors.filter((factor) => factor.source === "manual" && factor.enabled).map((factor) => factor.key);
}

// ------------------------------- integridad de la ficha -------------------------------

export interface KycSnapshot {
  isCompany: boolean;
  nationality: string | null;
  address: string | null;
  phone: string | null;
  hasCedula: boolean;
  hasRnc: boolean;
  profile: {
    hasIdDoc: boolean;
    residenceCountry: string | null;
    occupation: string | null;
    mainActivity: string | null;
    companyType: string | null;
    registryNumber: string | null;
    purpose: string | null;
    originOfFunds: string | null;
    sanctionsCheckedOn: string | null;
  } | null;
  representativeCount: number;
  beneficialOwnerCount: number;
  attachmentKinds: readonly string[];
}

export interface KycGap {
  key: KycFieldKey;
  label: string;
}

function filled(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

function fieldSatisfied(key: KycFieldKey, snapshot: KycSnapshot): boolean {
  const profile = snapshot.profile;
  switch (key) {
    case "identity_number": return snapshot.hasCedula || Boolean(profile?.hasIdDoc);
    case "nationality": return filled(snapshot.nationality);
    case "residence_country": return filled(profile?.residenceCountry);
    case "address": return filled(snapshot.address);
    case "phone": return filled(snapshot.phone);
    case "occupation": return filled(profile?.occupation);
    case "support_document": return snapshot.attachmentKinds.includes("address_proof");
    case "origin_of_funds": return filled(profile?.originOfFunds);
    case "purpose": return filled(profile?.purpose);
    case "sanctions_check": return filled(profile?.sanctionsCheckedOn);
    case "company_type": return filled(profile?.companyType);
    case "registry": return filled(profile?.registryNumber);
    case "rnc": return snapshot.hasRnc;
    case "beneficial_owner": return snapshot.beneficialOwnerCount > 0;
    case "representative": return snapshot.representativeCount > 0;
    // El poder solo corresponde cuando hay alguien que actúa en nombre de la empresa (art. 23, 2 g).
    case "power_of_attorney": return snapshot.representativeCount === 0 || snapshot.attachmentKinds.includes("power_of_attorney");
    case "main_activity": return filled(profile?.mainActivity);
    default: return true;
  }
}

export function evaluateKyc(snapshot: KycSnapshot, config: ComplianceConfig): { complete: boolean; missing: KycGap[] } {
  const required: readonly KycFieldKey[] = snapshot.isCompany ? config.requiredCompany : config.requiredIndividual;
  const missing = required
    .filter((key) => !fieldSatisfied(key, snapshot))
    .map((key) => ({ key, label: KYC_FIELD_LABELS[key] }));
  return { complete: missing.length === 0, missing };
}

// ------------------------------- revisión periódica -------------------------------

function parseDateOnly(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const parts = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (check.getUTCFullYear() !== parts.year || check.getUTCMonth() !== parts.month - 1 || check.getUTCDate() !== parts.day) return null;
  return parts;
}

/** Fecha AAAA-MM-DD que existe en el calendario («2026-02-30» no). */
export function isValidDateOnly(value: string): boolean {
  return parseDateOnly(value) !== null;
}

/** Suma meses a una fecha AAAA-MM-DD; si el día no existe en el mes destino queda en el último día del mes. */
export function addMonths(date: string, months: number): string {
  const parts = parseDateOnly(date);
  if (!parts) throw new Error("Fecha inválida");
  const index = parts.year * 12 + (parts.month - 1) + months;
  const year = Math.floor(index / 12);
  const month = index % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(parts.day, lastDay);
  return `${String(year).padStart(4, "0")}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Cliente habitual: dos o más operaciones en 12 meses (art. 3 c de la Norma). */
export const HABITUAL_MIN_OPERATIONS = 2;

export function isHabitualCustomer(operationsInLast12Months: number): boolean {
  return operationsInLast12Months >= HABITUAL_MIN_OPERATIONS;
}

export function nextReviewOn(reviewedOn: string, habitual: boolean, config: Pick<ComplianceConfig, "reviewMonthsHabitual" | "reviewMonthsOccasional">): string {
  return addMonths(reviewedOn, habitual ? config.reviewMonthsHabitual : config.reviewMonthsOccasional);
}

export type ReviewStatus = "none" | "ok" | "soon" | "overdue";
export const REVIEW_SOON_DAYS = 30;

export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  none: "Sin revisar",
  ok: "Al día",
  soon: "Revisión próxima",
  overdue: "Revisión vencida"
};

export function reviewStatus(nextReview: string | null | undefined, today: string): ReviewStatus {
  if (!nextReview) return "none";
  if (nextReview < today) return "overdue";
  const limit = new Date(`${today}T00:00:00Z`);
  limit.setUTCDate(limit.getUTCDate() + REVIEW_SOON_DAYS);
  return nextReview <= limit.toISOString().slice(0, 10) ? "soon" : "ok";
}

export function todayInSantoDomingo(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

// ------------------------------- roles -------------------------------

/** Quien edita clientes llena la ficha; la aprobación de un PEP y el cambio manual del riesgo, la alta gerencia (art. 28). */
export const KYC_MANAGER_ROLES = ["owner", "admin", "manager"] as const;

export function canManageKyc(role: string | null | undefined): boolean {
  return KYC_MANAGER_ROLES.some((allowed) => allowed === role);
}

export const ID_DOC_TYPE_LABELS: Record<"cedula" | "passport" | "other", string> = {
  cedula: "Cédula",
  passport: "Pasaporte",
  other: "Otro documento"
};

export function isIdDocType(value: unknown): value is keyof typeof ID_DOC_TYPE_LABELS {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(ID_DOC_TYPE_LABELS, value);
}

export const RELATED_ROLE_LABELS = {
  representative: "Representante",
  beneficial_owner: "Beneficiario final"
} as const;

/** Muestra solo los últimos cuatro caracteres de un documento. */
export function maskIdentifier(value: string | null | undefined): string {
  if (!value) return "—";
  const clean = value.trim();
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}
