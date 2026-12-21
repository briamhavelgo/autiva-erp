import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { loadYearCloseResultAccountOptions } from "@/lib/accounting-year-close-options";
import { AccountingProfileForm, type AccountingProfile } from "./profile-form";

export default async function AccountingSettingsPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("accounting.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: profiles }, { data: dealer }, { data: setting }, resultAccountOptions] = await Promise.all([
    supabase
      .from("dealer_accounting_profiles")
      .select("id, version, status, legal_name, document_type, document_number, framework_code, framework_name, framework_reference, framework_version, base_currency, presentation_currency, fiscal_year_start_month, effective_from, approver_name, approver_function, evidence_reference, approved_at, created_at")
      .eq("dealer_id", dealerId)
      .order("version", { ascending: false }),
    supabase.from("dealers").select("name, legal_name, rnc, issuer_document, issuer_document_type").eq("id", dealerId).maybeSingle(),
    supabase.from("dealer_accounting_settings").select("default_result_account_id").eq("dealer_id", dealerId).maybeSingle(),
    loadYearCloseResultAccountOptions(supabase, dealerId)
  ]);

  const list = (profiles ?? []) as AccountingProfile[];
  const active = list.find((profile) => profile.status === "active") ?? null;
  const draft = list.find((profile) => profile.status === "draft") ?? null;
  const fallback: AccountingProfile | null = dealer ? {
    id: "",
    version: 0,
    status: "draft",
    legal_name: dealer.legal_name ?? dealer.name,
    document_type: dealer.issuer_document_type === "cedula" ? "cedula" : "rnc",
    document_number: (dealer.issuer_document ?? dealer.rnc ?? "").replace(/\D/g, ""),
    framework_code: "niif_pymes",
    framework_name: "NIIF para Pymes",
    framework_reference: null,
    framework_version: null,
    base_currency: "DOP",
    presentation_currency: "DOP",
    fiscal_year_start_month: 1,
    effective_from: null,
    approver_name: null,
    approver_function: null,
    evidence_reference: null,
    approved_at: null,
    created_at: null
  } : null;

  const role = session.profile.role;
  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración contable"
        description="Entidad, RNC, marco, calendario y monedas propios de este dealer"
      />
      <AccountingProfileForm
        initial={draft ?? active ?? fallback}
        active={active}
        history={list}
        resultAccountOptions={resultAccountOptions}
        resultAccountId={setting?.default_result_account_id ?? null}
        canEdit={["owner", "admin"].includes(role)}
        canApprove={["owner", "admin"].includes(role)}
        canEditYearCloseAccount={permissions.has("accounting.year_close")}
      />
    </div>
  );
}
