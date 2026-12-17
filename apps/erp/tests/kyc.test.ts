import { describe, expect, it } from "vitest";
import {
  BUILT_IN_RISK_FACTORS,
  DEFAULT_REQUIRED_COMPANY,
  DEFAULT_REQUIRED_INDIVIDUAL,
  addMonths,
  canManageKyc,
  computeRisk,
  configFromRow,
  defaultComplianceConfig,
  diligenceFor,
  effectiveRiskLevel,
  evaluateKyc,
  isHabitualCustomer,
  levelForScore,
  maskIdentifier,
  mergeRiskFactors,
  nextReviewOn,
  reviewStatus,
  riskFactorsToStored,
  type ComplianceSettingsRow,
  type KycSnapshot
} from "@/lib/kyc";

const config = defaultComplianceConfig();

function individual(overrides: Partial<KycSnapshot> = {}): KycSnapshot {
  return {
    isCompany: false,
    nationality: "Dominicana",
    address: "Calle 1",
    phone: "8095550101",
    hasCedula: true,
    hasRnc: false,
    profile: {
      hasIdDoc: false,
      residenceCountry: "DO",
      occupation: "Ingeniero",
      mainActivity: null,
      companyType: null,
      registryNumber: null,
      purpose: null,
      originOfFunds: "Salario",
      sanctionsCheckedOn: "2026-12-10"
    },
    representativeCount: 0,
    beneficialOwnerCount: 0,
    attachmentKinds: ["address_proof"],
    ...overrides
  };
}

function company(overrides: Partial<KycSnapshot> = {}): KycSnapshot {
  return {
    isCompany: true,
    nationality: "Dominicana",
    address: "Av. Principal 5",
    phone: "8095550102",
    hasCedula: false,
    hasRnc: true,
    profile: {
      hasIdDoc: false,
      residenceCountry: "DO",
      occupation: null,
      mainActivity: "Transporte",
      companyType: "SRL",
      registryNumber: "12345SD",
      purpose: null,
      originOfFunds: "Ventas",
      sanctionsCheckedOn: "2026-12-10"
    },
    representativeCount: 1,
    beneficialOwnerCount: 1,
    attachmentKinds: ["company_registry", "power_of_attorney"],
    ...overrides
  };
}

describe("valores por defecto de la Norma 02-2018", () => {
  it("pide los datos mínimos del art. 23 para persona física", () => {
    for (const key of ["identity_number", "nationality", "residence_country", "address", "phone", "occupation", "support_document"] as const) {
      expect(DEFAULT_REQUIRED_INDIVIDUAL).toContain(key);
    }
  });

  it("pide los datos mínimos del art. 23 para persona jurídica", () => {
    for (const key of ["company_type", "registry", "rnc", "beneficial_owner", "address", "phone", "main_activity", "power_of_attorney"] as const) {
      expect(DEFAULT_REQUIRED_COMPANY).toContain(key);
    }
  });

  it("clasifica en tres niveles y cada nivel tiene su diligencia", () => {
    expect(levelForScore(0, config)).toBe("low");
    expect(levelForScore(29, config)).toBe("low");
    expect(levelForScore(30, config)).toBe("medium");
    expect(levelForScore(59, config)).toBe("medium");
    expect(levelForScore(60, config)).toBe("high");
    expect(diligenceFor("low")).toBe("simplified");
    expect(diligenceFor("medium")).toBe("normal");
    expect(diligenceFor("high")).toBe("enhanced");
  });

  it("los casos que el art. 26 manda tratar con diligencia ampliada dan riesgo alto por sí solos", () => {
    for (const key of ["pep", "high_risk_country", "complex_structure", "shell_company", "previous_ros"]) {
      const factor = BUILT_IN_RISK_FACTORS.find((item) => item.key === key);
      expect(factor, key).toBeDefined();
      expect(levelForScore(factor!.points, config), key).toBe("high");
    }
  });
});

describe("integridad de la ficha", () => {
  it("una persona física con todos los datos está completa", () => {
    expect(evaluateKyc(individual(), config)).toEqual({ complete: true, missing: [] });
  });

  it("lista lo que falta con su nombre", () => {
    const result = evaluateKyc(individual({ phone: null, attachmentKinds: [] }), config);
    expect(result.complete).toBe(false);
    expect(result.missing.map((gap) => gap.key)).toEqual(["phone", "support_document"]);
    expect(result.missing[0]!.label).toBe("Teléfono");
  });

  it("acepta un pasaporte guardado en la ficha en lugar de la cédula", () => {
    const snapshot = individual({ hasCedula: false });
    expect(evaluateKyc(snapshot, config).missing.map((gap) => gap.key)).toEqual(["identity_number"]);
    snapshot.profile!.hasIdDoc = true;
    expect(evaluateKyc(snapshot, config).complete).toBe(true);
  });

  it("sin ficha todo lo obligatorio falta", () => {
    const result = evaluateKyc(individual({ profile: null, attachmentKinds: [] }), config);
    expect(result.missing.map((gap) => gap.key)).toEqual(
      expect.arrayContaining(["residence_country", "occupation", "origin_of_funds", "sanctions_check", "support_document"])
    );
  });

  it("una empresa completa lo está y pide beneficiario final y registro", () => {
    expect(evaluateKyc(company(), config).complete).toBe(true);
    const result = evaluateKyc(company({ beneficialOwnerCount: 0, representativeCount: 0, hasRnc: false }), config);
    expect(result.missing.map((gap) => gap.key)).toEqual(["rnc", "beneficial_owner"]);
  });

  it("el poder de representación solo se exige si hay quien actúe en nombre de la empresa", () => {
    expect(evaluateKyc(company({ representativeCount: 0, attachmentKinds: ["company_registry"] }), config).complete).toBe(true);
    const withRepresentative = evaluateKyc(company({ representativeCount: 1, attachmentKinds: ["company_registry"] }), config);
    expect(withRepresentative.missing.map((gap) => gap.key)).toEqual(["power_of_attorney"]);
  });

  it("respeta los campos obligatorios que elige cada concesionario", () => {
    const relaxed = { ...config, requiredIndividual: ["identity_number" as const] };
    expect(evaluateKyc(individual({ phone: null, attachmentKinds: [], profile: null }), relaxed).complete).toBe(true);
    const strict = { ...config, requiredIndividual: [...config.requiredIndividual, "purpose" as const] };
    expect(evaluateKyc(individual(), strict).missing.map((gap) => gap.key)).toEqual(["purpose"]);
  });

  it("un texto en blanco cuenta como vacío", () => {
    expect(evaluateKyc(individual({ address: "   " }), config).missing.map((gap) => gap.key)).toEqual(["address"]);
  });
});

describe("matriz de riesgo", () => {
  it("sin factores el riesgo es bajo", () => {
    expect(computeRisk({ isPep: false, residenceCountry: "DO", flags: [] }, config)).toMatchObject({ score: 0, level: "low", factors: [] });
  });

  it("un PEP es riesgo alto aunque no tenga otro factor", () => {
    const result = computeRisk({ isPep: true, residenceCountry: "DO", flags: [] }, config);
    expect(result.level).toBe("high");
    expect(result.factors.map((factor) => factor.key)).toEqual(["pep"]);
  });

  it("un no residente suma puntos; sin país de residencia no se asume nada", () => {
    expect(computeRisk({ isPep: false, residenceCountry: "US", flags: [] }, config).factors.map((f) => f.key)).toEqual(["non_resident"]);
    expect(computeRisk({ isPep: false, residenceCountry: null, flags: [] }, config).score).toBe(0);
  });

  it("los factores suman y pueden pasar de medio a alto", () => {
    const medium = computeRisk({ isPep: false, residenceCountry: "US", flags: ["remote_channel"] }, config);
    expect(medium.score).toBe(40);
    expect(medium.level).toBe("medium");
    const high = computeRisk({ isPep: false, residenceCountry: "US", flags: ["remote_channel", "third_party"] }, config);
    expect(high.score).toBe(70);
    expect(high.level).toBe("high");
  });

  it("ignora factores desactivados y claves desconocidas", () => {
    const off = {
      ...config,
      riskFactors: config.riskFactors.map((factor) => (factor.key === "high_risk_country" ? { ...factor, enabled: false } : factor))
    };
    expect(computeRisk({ isPep: false, residenceCountry: "DO", flags: ["high_risk_country", "inventado"] }, off).score).toBe(0);
  });

  it("el ajuste manual manda sobre el cálculo", () => {
    expect(effectiveRiskLevel("low", "high")).toBe("high");
    expect(effectiveRiskLevel("high", null)).toBe("high");
    expect(effectiveRiskLevel("medium", undefined)).toBe("medium");
  });
});

describe("configuración por concesionario", () => {
  const row = (overrides: Partial<ComplianceSettingsRow> = {}): ComplianceSettingsRow => ({
    dealer_id: "d",
    officer_name: "Ana Pérez",
    officer_position: "Gerente",
    officer_email: null,
    officer_phone: null,
    officer_uaf_registered_on: null,
    officer_profile_id: null,
    cash_report_threshold_usd: 15000,
    reference_exchange_rate: null,
    beneficial_owner_threshold_pct: 25,
    review_months_habitual: 6,
    review_months_occasional: 18,
    risk_medium_from: 20,
    risk_high_from: 50,
    required_fields_individual: null,
    required_fields_company: ["rnc", "beneficial_owner", "no_existe"],
    risk_factors: [],
    training_officer_min_hours: 12,
    training_general_min_per_year: 1,
    training_staff_roles: ["owner", "admin", "manager", "sales", "finance", "service"],
    updated_at: "2026-12-15T00:00:00Z",
    updated_by: null,
    ...overrides
  });

  it("sin fila usa los valores por defecto", () => {
    expect(configFromRow(null)).toEqual(defaultComplianceConfig());
  });

  it("usa lo guardado y los campos obligatorios por defecto cuando no hay lista", () => {
    const loaded = configFromRow(row());
    expect(loaded.officerName).toBe("Ana Pérez");
    expect(loaded.reviewMonthsHabitual).toBe(6);
    expect(loaded.beneficialOwnerThresholdPct).toBe(25);
    expect(loaded.requiredIndividual).toEqual([...DEFAULT_REQUIRED_INDIVIDUAL]);
    expect(loaded.requiredCompany).toEqual(["rnc", "beneficial_owner"]);
  });

  it("aplica las diferencias de los factores y descarta datos malformados", () => {
    const factors = mergeRiskFactors([
      { key: "pep", points: 80, enabled: true },
      { key: "remote_channel", points: 999, enabled: false },
      { key: "custom_1", label: "Compra para reventa", points: 25, enabled: true },
      { key: "custom_9", label: "Fuera de rango", points: 10 },
      "basura",
      { points: 5 }
    ]);
    expect(factors.find((f) => f.key === "pep")?.points).toBe(80);
    expect(factors.find((f) => f.key === "remote_channel")).toMatchObject({ points: 100, enabled: false });
    expect(factors.find((f) => f.key === "custom_1")).toMatchObject({ label: "Compra para reventa", points: 25, custom: true });
    expect(factors.some((f) => f.key === "custom_9")).toBe(false);
  });

  it("guarda solo las diferencias frente a los valores por defecto", () => {
    expect(riskFactorsToStored(defaultComplianceConfig().riskFactors)).toEqual([]);
    const changed = defaultComplianceConfig().riskFactors.map((factor) => (factor.key === "pep" ? { ...factor, points: 90 } : factor));
    expect(riskFactorsToStored(changed)).toEqual([{ key: "pep", points: 90, enabled: true }]);
  });
});

describe("revisión periódica", () => {
  it("suma meses sin pasarse del último día del mes", () => {
    expect(addMonths("2026-12-15", 12)).toBe("2027-12-15");
    expect(addMonths("2026-12-15", 24)).toBe("2028-12-15");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2027-12-31", 2)).toBe("2028-02-29");
    expect(addMonths("2026-11-30", 3)).toBe("2027-02-28");
  });

  it("rechaza fechas que no existen", () => {
    expect(() => addMonths("2026-02-30", 1)).toThrow();
    expect(() => addMonths("hoy", 1)).toThrow();
  });

  it("un cliente es habitual con dos o más operaciones en 12 meses", () => {
    expect(isHabitualCustomer(1)).toBe(false);
    expect(isHabitualCustomer(2)).toBe(true);
  });

  it("habitual se revisa cada año y ocasional cada dos", () => {
    expect(nextReviewOn("2026-12-15", true, config)).toBe("2027-12-15");
    expect(nextReviewOn("2026-12-15", false, config)).toBe("2028-12-15");
  });

  it("marca la revisión como vencida, próxima o al día", () => {
    expect(reviewStatus(null, "2026-12-15")).toBe("none");
    expect(reviewStatus("2026-12-14", "2026-12-15")).toBe("overdue");
    expect(reviewStatus("2026-12-15", "2026-12-15")).toBe("soon");
    expect(reviewStatus("2027-01-14", "2026-12-15")).toBe("soon");
    expect(reviewStatus("2027-01-15", "2026-12-15")).toBe("ok");
  });
});

describe("roles y datos sensibles", () => {
  it("la aprobación de un PEP y el ajuste de riesgo son de la alta gerencia", () => {
    for (const role of ["owner", "admin", "manager"]) expect(canManageKyc(role)).toBe(true);
    for (const role of ["sales", "finance", "viewer", "service", null, undefined]) expect(canManageKyc(role)).toBe(false);
  });

  it("muestra solo los últimos cuatro caracteres de un documento", () => {
    expect(maskIdentifier("00112345678")).toBe("••••5678");
    expect(maskIdentifier("AB12")).toBe("••••");
    expect(maskIdentifier(null)).toBe("—");
  });
});
