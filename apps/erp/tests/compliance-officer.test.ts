import { describe, expect, it } from "vitest";
import { canUserReviewSuspicions, isComplianceOfficer, loadOfficerCandidates } from "@/lib/compliance-officer-data";
import { BUILT_IN_RISK_FACTORS, defaultComplianceConfig } from "@/lib/kyc";
import { parseComplianceSettings } from "@/lib/kyc-settings";
import { canBeComplianceOfficer, canReviewSuspicions } from "@/lib/permissions";

const OFFICER = "11111111-1111-4111-8111-111111111120";
const DEALER = "d0000000-0000-4000-8000-000000000001";

/** Cliente de servicio de mentira: responde cada tabla con lo que se le indica. */
function fakeAdmin(tables: { settings?: { officer_profile_id: string | null } | null; profile?: { role: string; is_active: boolean } | null; candidates?: { id: string; full_name: string; role: string }[] }) {
  const query = (result: unknown) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "in", "order"]) chain[method] = () => chain;
    chain.maybeSingle = async () => ({ data: result, error: null });
    chain.then = (resolve: (value: unknown) => void) => resolve({ data: result, error: null });
    return chain;
  };
  return {
    from(table: string) {
      if (table === "dealer_compliance_settings") return query(tables.settings ?? null);
      if (table === "profiles") return query(tables.candidates ?? tables.profile ?? null);
      throw new Error(`tabla inesperada: ${table}`);
    }
  } as unknown as Parameters<typeof isComplianceOfficer>[0];
}

describe("quién puede ser oficial de cumplimiento", () => {
  it("los roles que ya entran al módulo de cumplimiento", () => {
    for (const role of ["owner", "admin", "manager", "finance"]) expect(canBeComplianceOfficer(role)).toBe(true);
    for (const role of ["sales", "service", "mechanic", "viewer", "", null, undefined]) expect(canBeComplianceOfficer(role)).toBe(false);
  });
});

describe("acceso a los casos de operaciones sospechosas (art. 39)", () => {
  it("el dueño y el administrador siempre los leen", () => {
    expect(canReviewSuspicions("owner")).toBe(true);
    expect(canReviewSuspicions("admin")).toBe(true);
  });

  it("un gerente o finanzas solo si son el oficial designado", () => {
    expect(canReviewSuspicions("manager")).toBe(false);
    expect(canReviewSuspicions("finance")).toBe(false);
    expect(canReviewSuspicions("manager", true)).toBe(true);
    expect(canReviewSuspicions("finance", true)).toBe(true);
  });

  it("designar al oficial no abre el registro a quien no puede serlo", () => {
    for (const role of ["sales", "service", "mechanic", "viewer", null, undefined]) expect(canReviewSuspicions(role, true)).toBe(false);
  });
});

describe("oficial designado en la base", () => {
  it("es oficial si es el designado y sigue activo con un rol permitido", async () => {
    const admin = fakeAdmin({ settings: { officer_profile_id: OFFICER }, profile: { role: "manager", is_active: true } });
    expect(await isComplianceOfficer(admin, DEALER, OFFICER)).toBe(true);
  });

  it("otro usuario no lo es", async () => {
    const admin = fakeAdmin({ settings: { officer_profile_id: OFFICER }, profile: { role: "manager", is_active: true } });
    expect(await isComplianceOfficer(admin, DEALER, "22222222-2222-4222-8222-222222222222")).toBe(false);
  });

  it("sin designación nadie lo es", async () => {
    expect(await isComplianceOfficer(fakeAdmin({ settings: null }), DEALER, OFFICER)).toBe(false);
    expect(await isComplianceOfficer(fakeAdmin({ settings: { officer_profile_id: null } }), DEALER, OFFICER)).toBe(false);
  });

  it("si se desactiva o cambia a un rol sin acceso, deja de serlo", async () => {
    expect(await isComplianceOfficer(fakeAdmin({ settings: { officer_profile_id: OFFICER }, profile: { role: "manager", is_active: false } }), DEALER, OFFICER)).toBe(false);
    expect(await isComplianceOfficer(fakeAdmin({ settings: { officer_profile_id: OFFICER }, profile: { role: "sales", is_active: true } }), DEALER, OFFICER)).toBe(false);
  });

  it("puede leer los casos: dueño y administrador sin consultar, gerente y finanzas solo si son el oficial", async () => {
    const asManager = fakeAdmin({ settings: { officer_profile_id: OFFICER }, profile: { role: "manager", is_active: true } });
    expect(await canUserReviewSuspicions(asManager, DEALER, "x", "owner")).toBe(true);
    expect(await canUserReviewSuspicions(asManager, DEALER, OFFICER, "manager")).toBe(true);
    expect(await canUserReviewSuspicions(asManager, DEALER, "otro", "manager")).toBe(false);
    expect(await canUserReviewSuspicions(asManager, DEALER, OFFICER, "sales")).toBe(false);
  });

  it("lista como candidatos al personal activo con rol permitido", async () => {
    const admin = fakeAdmin({ candidates: [{ id: OFFICER, full_name: "Ana Pérez", role: "manager" }] });
    expect(await loadOfficerCandidates(admin, DEALER)).toEqual([{ id: OFFICER, fullName: "Ana Pérez", role: "manager" }]);
  });
});

describe("formulario de configuración: usuario oficial", () => {
  function form(officer: string | null): FormData {
    const defaults = defaultComplianceConfig();
    const data = new FormData();
    const values: Record<string, string | string[]> = {
      cash_report_threshold_usd: "15000",
      beneficial_owner_threshold_pct: "20",
      review_months_habitual: "12",
      review_months_occasional: "24",
      risk_medium_from: "30",
      risk_high_from: "60",
      required_individual: [...defaults.requiredIndividual],
      required_company: [...defaults.requiredCompany]
    };
    if (officer !== null) values.officer_profile_id = officer;
    for (const [name, value] of Object.entries(values)) for (const item of Array.isArray(value) ? value : [value]) data.append(name, item);
    for (const factor of BUILT_IN_RISK_FACTORS) {
      data.set(`factor_points_${factor.key}`, String(factor.points));
      data.set(`factor_enabled_${factor.key}`, "on");
    }
    return data;
  }

  it("sin elegir a nadie, ejercen el dueño y el administrador", () => {
    const result = parseComplianceSettings(form(""), "2026-12-16");
    expect("value" in result && result.value.officerProfileId).toBeNull();
  });

  it("acepta un usuario y lo guarda en minúsculas", () => {
    const result = parseComplianceSettings(form(OFFICER.toUpperCase()), "2026-12-16");
    expect("value" in result && result.value.officerProfileId).toBe(OFFICER);
  });

  it("rechaza un valor que no es un usuario", () => {
    expect(parseComplianceSettings(form("no-es-un-uuid"), "2026-12-16")).toEqual({ error: "El usuario designado como oficial no es válido" });
  });
});
