import {
  BUILT_IN_RISK_FACTORS,
  CUSTOM_FACTOR_COUNT,
  MAX_RISK_POINTS,
  customFactorKey,
  isCompanyFieldKey,
  isIndividualFieldKey,
  isValidDateOnly,
  type CompanyFieldKey,
  type IndividualFieldKey,
  type RiskFactor
} from "@/lib/kyc";

export interface ComplianceSettingsInput {
  officerName: string | null;
  officerPosition: string | null;
  officerEmail: string | null;
  officerPhone: string | null;
  officerUafRegisteredOn: string | null;
  /** Usuario designado como oficial; el servidor comprueba que sea del concesionario y pueda serlo. */
  officerProfileId: string | null;
  cashReportThresholdUsd: number;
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

function text(formData: FormData, name: string): string | null {
  const value = formData.get(name);
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean ? clean : null;
}

function numberField(formData: FormData, name: string): number {
  const value = text(formData, name);
  return value === null ? Number.NaN : Number(value.replace(",", "."));
}

function pointsField(formData: FormData, name: string): number {
  const value = numberField(formData, name);
  if (!Number.isFinite(value) || value < 0 || value > MAX_RISK_POINTS || !Number.isInteger(value)) return Number.NaN;
  return value;
}

function limitedText(formData: FormData, name: string, label: string, min: number, max: number): { value: string | null; error?: string } {
  const value = text(formData, name);
  if (value === null) return { value: null };
  if (value.length < min || value.length > max) return { value: null, error: `${label}: entre ${min} y ${max} caracteres` };
  return { value };
}

/** Valida el formulario de Configuración, Cumplimiento. Devuelve el primer error con un mensaje para el usuario. */
export function parseComplianceSettings(formData: FormData, today: string): { value: ComplianceSettingsInput } | { error: string } {
  for (const [name, label, min, max] of [
    ["officer_name", "Nombre del oficial de cumplimiento", 2, 120],
    ["officer_position", "Cargo del oficial de cumplimiento", 2, 120],
    ["officer_email", "Correo del oficial de cumplimiento", 3, 160],
    ["officer_phone", "Teléfono del oficial de cumplimiento", 5, 40]
  ] as const) {
    const checked = limitedText(formData, name, label, min, max);
    if (checked.error) return { error: checked.error };
  }
  const email = text(formData, "officer_email");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "El correo del oficial de cumplimiento no es válido" };
  const registeredOn = text(formData, "officer_uaf_registered_on");
  if (registeredOn && !isValidDateOnly(registeredOn)) return { error: "La fecha de registro del oficial en la UAF no es válida" };
  if (registeredOn && registeredOn > today) return { error: "La fecha de registro del oficial en la UAF no puede ser futura" };

  const officerProfileId = text(formData, "officer_profile_id");
  if (officerProfileId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(officerProfileId)) return { error: "El usuario designado como oficial no es válido" };

  const cash = numberField(formData, "cash_report_threshold_usd");
  if (!Number.isFinite(cash) || cash <= 0 || cash > 10_000_000) return { error: "El umbral de efectivo debe ser mayor que 0 y no pasar de 10,000,000 USD" };
  const rateText = text(formData, "reference_exchange_rate");
  const rate = rateText ? numberField(formData, "reference_exchange_rate") : null;
  if (rate !== null && (!Number.isFinite(rate) || rate <= 0 || rate > 10_000)) return { error: "El tipo de cambio de referencia debe ser mayor que 0 y no pasar de 10,000 pesos por dólar" };
  const owner = numberField(formData, "beneficial_owner_threshold_pct");
  if (!Number.isFinite(owner) || owner <= 0 || owner > 100) return { error: "El porcentaje del beneficiario final debe estar entre 0.01 y 100" };
  const habitual = numberField(formData, "review_months_habitual");
  const occasional = numberField(formData, "review_months_occasional");
  if (!Number.isInteger(habitual) || habitual < 1 || habitual > 60) return { error: "La revisión de clientes habituales debe ser de 1 a 60 meses" };
  if (!Number.isInteger(occasional) || occasional < 1 || occasional > 120) return { error: "La revisión de clientes ocasionales debe ser de 1 a 120 meses" };
  if (occasional < habitual) return { error: "Un cliente ocasional no puede revisarse con más frecuencia que uno habitual" };
  const medium = numberField(formData, "risk_medium_from");
  const high = numberField(formData, "risk_high_from");
  if (!Number.isInteger(medium) || medium < 1 || medium > 1000) return { error: "El puntaje de riesgo medio debe ser un entero de 1 a 1000" };
  if (!Number.isInteger(high) || high <= medium || high > 1000) return { error: "El puntaje de riesgo alto debe ser un entero mayor que el del riesgo medio" };

  const riskFactors: RiskFactor[] = [];
  for (const factor of BUILT_IN_RISK_FACTORS) {
    const points = pointsField(formData, `factor_points_${factor.key}`);
    if (Number.isNaN(points)) return { error: `Los puntos de «${factor.label}» deben ser un entero de 0 a ${MAX_RISK_POINTS}` };
    riskFactors.push({ ...factor, points, enabled: formData.get(`factor_enabled_${factor.key}`) === "on" });
  }
  for (let slot = 1; slot <= CUSTOM_FACTOR_COUNT; slot += 1) {
    const label = text(formData, `custom_label_${slot}`);
    if (!label) continue;
    if (label.length < 3 || label.length > 80) return { error: "El nombre de un factor propio debe tener entre 3 y 80 caracteres" };
    const points = pointsField(formData, `custom_points_${slot}`);
    if (Number.isNaN(points)) return { error: `Los puntos de «${label}» deben ser un entero de 0 a ${MAX_RISK_POINTS}` };
    riskFactors.push({
      key: customFactorKey(slot),
      label,
      norm: "",
      points,
      enabled: formData.get(`custom_enabled_${slot}`) === "on",
      source: "manual",
      custom: true
    });
  }

  return {
    value: {
      officerName: text(formData, "officer_name"),
      officerPosition: text(formData, "officer_position"),
      officerEmail: email,
      officerPhone: text(formData, "officer_phone"),
      officerUafRegisteredOn: registeredOn,
      officerProfileId: officerProfileId ? officerProfileId.toLowerCase() : null,
      cashReportThresholdUsd: cash,
      referenceExchangeRate: rate,
      beneficialOwnerThresholdPct: owner,
      reviewMonthsHabitual: habitual,
      reviewMonthsOccasional: occasional,
      riskMediumFrom: medium,
      riskHighFrom: high,
      requiredIndividual: [...new Set(formData.getAll("required_individual"))].filter(isIndividualFieldKey),
      requiredCompany: [...new Set(formData.getAll("required_company"))].filter(isCompanyFieldKey),
      riskFactors
    }
  };
}
