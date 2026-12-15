import { describe, expect, it } from "vitest";
import { BUILT_IN_RISK_FACTORS, defaultComplianceConfig } from "@/lib/kyc";
import { parseComplianceSettings } from "@/lib/kyc-settings";

const TODAY = "2026-12-15";

/** Formulario tal como lo envía la pantalla con los valores por defecto. */
function validForm(overrides: Record<string, string | string[]> = {}): FormData {
  const defaults = defaultComplianceConfig();
  const values: Record<string, string | string[]> = {
    officer_name: "Ana Pérez",
    officer_position: "Gerente general",
    officer_email: "ana@ejemplo.com",
    officer_phone: "809-555-0101",
    officer_uaf_registered_on: "2026-11-01",
    cash_report_threshold_usd: "15000",
    beneficial_owner_threshold_pct: "20",
    review_months_habitual: "12",
    review_months_occasional: "24",
    risk_medium_from: "30",
    risk_high_from: "60",
    required_individual: [...defaults.requiredIndividual],
    required_company: [...defaults.requiredCompany],
    ...overrides
  };
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) {
    for (const item of Array.isArray(value) ? value : [value]) form.append(name, item);
  }
  for (const factor of BUILT_IN_RISK_FACTORS) {
    if (!(`factor_points_${factor.key}` in overrides)) form.set(`factor_points_${factor.key}`, String(factor.points));
    if (!(`factor_enabled_${factor.key}` in overrides)) form.set(`factor_enabled_${factor.key}`, "on");
  }
  for (const [name, value] of Object.entries(overrides)) {
    if (name.startsWith("factor_") || name.startsWith("custom_")) form.set(name, String(value));
  }
  return form;
}

function error(form: FormData): string {
  const result = parseComplianceSettings(form, TODAY);
  if (!("error" in result)) throw new Error("se esperaba un error");
  return result.error;
}

describe("ajustes de cumplimiento", () => {
  it("acepta el formulario con los valores por defecto", () => {
    const result = parseComplianceSettings(validForm(), TODAY);
    if ("error" in result) throw new Error(result.error);
    expect(result.value.officerName).toBe("Ana Pérez");
    expect(result.value.cashReportThresholdUsd).toBe(15000);
    expect(result.value.riskFactors).toHaveLength(BUILT_IN_RISK_FACTORS.length);
    expect(result.value.requiredIndividual).toEqual(defaultComplianceConfig().requiredIndividual);
  });

  it("el oficial puede quedar sin llenar", () => {
    const result = parseComplianceSettings(
      validForm({ officer_name: "", officer_position: "", officer_email: "", officer_phone: "", officer_uaf_registered_on: "" }),
      TODAY
    );
    if ("error" in result) throw new Error(result.error);
    expect(result.value.officerName).toBeNull();
    expect(result.value.officerUafRegisteredOn).toBeNull();
  });

  it("rechaza un correo, una fecha futura o un nombre demasiado corto", () => {
    expect(error(validForm({ officer_email: "no-es-correo" }))).toMatch(/correo/i);
    expect(error(validForm({ officer_uaf_registered_on: "2026-12-16" }))).toMatch(/futura/);
    expect(error(validForm({ officer_uaf_registered_on: "2026-02-30" }))).toMatch(/fecha/i);
    expect(error(validForm({ officer_name: "A" }))).toMatch(/Nombre/);
  });

  it("valida los umbrales", () => {
    expect(error(validForm({ cash_report_threshold_usd: "0" }))).toMatch(/efectivo/);
    expect(error(validForm({ cash_report_threshold_usd: "abc" }))).toMatch(/efectivo/);
    expect(error(validForm({ beneficial_owner_threshold_pct: "101" }))).toMatch(/beneficiario final/);
    expect(error(validForm({ beneficial_owner_threshold_pct: "0" }))).toMatch(/beneficiario final/);
  });

  it("el tipo de cambio de referencia es opcional y debe ser positivo", () => {
    const blank = parseComplianceSettings(validForm(), TODAY);
    if ("error" in blank) throw new Error(blank.error);
    expect(blank.value.referenceExchangeRate).toBeNull();

    const filled = parseComplianceSettings(validForm({ reference_exchange_rate: "59,85" }), TODAY);
    if ("error" in filled) throw new Error(filled.error);
    expect(filled.value.referenceExchangeRate).toBe(59.85);

    for (const bad of ["0", "-1", "abc", "10001"]) {
      expect(error(validForm({ reference_exchange_rate: bad })), bad).toMatch(/tipo de cambio/i);
    }
  });

  it("acepta coma decimal en los umbrales", () => {
    const result = parseComplianceSettings(validForm({ beneficial_owner_threshold_pct: "12,5" }), TODAY);
    if ("error" in result) throw new Error(result.error);
    expect(result.value.beneficialOwnerThresholdPct).toBe(12.5);
  });

  it("valida la frecuencia de revisión", () => {
    expect(error(validForm({ review_months_habitual: "0" }))).toMatch(/habituales/);
    expect(error(validForm({ review_months_habitual: "1.5" }))).toMatch(/habituales/);
    expect(error(validForm({ review_months_occasional: "121" }))).toMatch(/ocasionales/);
    expect(error(validForm({ review_months_habitual: "24", review_months_occasional: "12" }))).toMatch(/ocasional/);
  });

  it("el riesgo alto debe empezar después del medio", () => {
    expect(error(validForm({ risk_medium_from: "40", risk_high_from: "40" }))).toMatch(/alto/);
    expect(error(validForm({ risk_medium_from: "0" }))).toMatch(/medio/);
  });

  it("valida los puntos de cada factor", () => {
    expect(error(validForm({ factor_points_pep: "101" }))).toMatch(/PEP/);
    expect(error(validForm({ factor_points_pep: "-1" }))).toMatch(/PEP/);
    expect(error(validForm({ factor_points_pep: "x" }))).toMatch(/PEP/);
  });

  it("un factor sin marcar queda inactivo", () => {
    const form = validForm();
    form.delete("factor_enabled_remote_channel");
    const result = parseComplianceSettings(form, TODAY);
    if ("error" in result) throw new Error(result.error);
    expect(result.value.riskFactors.find((factor) => factor.key === "remote_channel")?.enabled).toBe(false);
    expect(result.value.riskFactors.find((factor) => factor.key === "pep")?.enabled).toBe(true);
  });

  it("guarda factores propios con nombre y descarta los vacíos", () => {
    const form = validForm({ custom_label_1: "Compra para reventa", custom_points_1: "25", custom_enabled_1: "on", custom_points_2: "10" });
    const result = parseComplianceSettings(form, TODAY);
    if ("error" in result) throw new Error(result.error);
    const custom = result.value.riskFactors.filter((factor) => factor.custom);
    expect(custom).toHaveLength(1);
    expect(custom[0]).toMatchObject({ key: "custom_1", label: "Compra para reventa", points: 25, enabled: true });
  });

  it("rechaza un factor propio con nombre muy corto o puntos inválidos", () => {
    expect(error(validForm({ custom_label_1: "ab", custom_points_1: "10" }))).toMatch(/factor propio/);
    expect(error(validForm({ custom_label_1: "Compra para reventa", custom_points_1: "500" }))).toMatch(/Compra para reventa/);
  });

  it("descarta campos obligatorios desconocidos o de otro tipo de persona", () => {
    const result = parseComplianceSettings(
      validForm({ required_individual: ["phone", "beneficial_owner", "inventado", "phone"], required_company: ["rnc", "occupation"] }),
      TODAY
    );
    if ("error" in result) throw new Error(result.error);
    expect(result.value.requiredIndividual).toEqual(["phone"]);
    expect(result.value.requiredCompany).toEqual(["rnc"]);
  });
});
