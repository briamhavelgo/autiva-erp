import Link from "next/link";
import { Files, ShieldCheck } from "lucide-react";
import { Button } from "@autiva/ui/components";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { IssuerForm } from "./issuer-form";
import { EcfForm, type EcfCertMeta } from "./ecf-form";
import { EcfPolicyForm } from "./ecf-policy-form";
import { AlertSettingsForm } from "./alert-settings-form";
import { SalesCatalogsCard, type FinancialEntity } from "./sales-catalogs-card";
import { SaleFeePolicyDraftCard } from "./sale-fee-policy-draft-card";
import { SaleDocumentPolicyManager } from "./sale-document-policy-manager";
import { isSellableVehicleStatus } from "@/lib/vehicle-sale-status";

function todayInSantoDomingo(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export default async function SettingsPage() {
  const session = await requireActiveDealer();
  const dealerId = session.profile.dealer_id;
  if (!dealerId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Configuración" description="Datos del concesionario, logo e identidad del emisor." />
        <p>No se encontró el concesionario activo.</p>
      </div>
    );
  }
  const supabase = await createSupabaseServerClient();
  const { data: dealer } = await supabase
    .from("dealers")
    .select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, logo_url, theme_color, ecf_enabled, ecf_cert_meta, ecf_cert_enc, ecf_mandatory_at, settings")
    .eq("id", dealerId)
    .single();
  const [{ data: sequences }, { data: contingencies }, { data: financialEntities }] = await Promise.all([
    supabase
      .from("ecf_sequences")
      .select("ecf_type, range_start, range_end, current, expires_at, enabled")
      .eq("dealer_id", dealerId),
    supabase
      .from("ecf_contingency_authorizations")
      .select("id, reference, reason, valid_from, valid_until, document_path, revoked_at")
      .eq("dealer_id", dealerId)
      .order("created_at", { ascending: false }),
    supabase
      .from("dealer_financial_entities")
      .select("id, kind, name, is_active")
      .eq("dealer_id", dealerId)
      .order("kind")
      .order("name")
  ]);
  const canManageEcfPolicy = session.profile.role === "owner" || session.profile.role === "admin";
  const canManageSaleDocumentPolicies = ["owner", "admin", "manager"].includes(session.profile.role);
  const saleFeePolicyData = canManageEcfPolicy
    ? await Promise.all([
        supabase
          .from("vehicles")
          .select("source, status")
          .eq("dealer_id", dealerId),
        supabase
          .from("dealer_sale_fee_policy_versions")
          .select("id, version, status, rules, proposed_valid_from, proposed_valid_until, created_at, activated_at")
          .eq("dealer_id", dealerId)
          .order("version", { ascending: false })
      ])
    : null;
  const saleFeePolicySources = saleFeePolicyData
    ? [...new Map((saleFeePolicyData[0].data ?? []).map(({ source, status }) => [
        source,
        { source, sellable: isSellableVehicleStatus(status) }
      ])).values()].sort((a, b) => a.source.localeCompare(b.source))
    : [];
  const saleFeePolicyDrafts = saleFeePolicyData?.[1].data ?? [];
  const saleDocumentPolicies = canManageSaleDocumentPolicies
    ? (await supabase
        .from("sale_document_policies")
        .select("id, modality, version, status")
        .eq("dealer_id", dealerId)
        .order("modality")
        .order("version", { ascending: false })).data ?? []
    : [];
  const saleDocumentPolicyIds = saleDocumentPolicies.map(({ id }) => id);
  const saleDocumentRequirements = saleDocumentPolicyIds.length
    ? (await supabase
        .from("sale_document_policy_requirements")
        .select("policy_id, stage, document_code")
        .eq("dealer_id", dealerId)
        .in("policy_id", saleDocumentPolicyIds)).data ?? []
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <PageHeader title="Configuración" description="Datos del concesionario, logo e identidad del emisor." />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/settings/compliance">
              <ShieldCheck className="mr-2 h-4 w-4" />
              Cumplimiento
            </Link>
          </Button>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link href="/settings/documents">
              <Files className="mr-2 h-4 w-4" />
              Plantillas documentales
            </Link>
          </Button>
        </div>
      </div>
      <div className="mb-6">
        <h2 className="text-lg font-semibold">Perfil e Identidad Fiscal del Concesionario</h2>
        <p className="text-sm text-muted-foreground">Configura el logo, color del sistema y datos fiscales para facturas y contratos.</p>
      </div>
      {dealer ? <IssuerForm issuer={dealer} /> : <p>No se encontró el concesionario.</p>}
      {dealer ? <AlertSettingsForm settings={dealer.settings} /> : null}
      <SalesCatalogsCard entities={(financialEntities ?? []) as FinancialEntity[]} />
      {canManageEcfPolicy ? <SaleFeePolicyDraftCard drafts={saleFeePolicyDrafts} sources={saleFeePolicySources} today={todayInSantoDomingo()} /> : null}
      {canManageSaleDocumentPolicies ? (
        <SaleDocumentPolicyManager
          policies={saleDocumentPolicies}
          requirements={saleDocumentRequirements}
        />
      ) : null}
      {dealer ? (
        <EcfForm
          enabled={dealer.ecf_enabled}
          hasCert={Boolean(dealer.ecf_cert_enc)}
          meta={(dealer.ecf_cert_meta as EcfCertMeta | null) ?? null}
        />
      ) : null}
      {dealer && canManageEcfPolicy ? (
        <EcfPolicyForm
          mandatoryAt={dealer.ecf_mandatory_at}
          sequences={sequences ?? []}
          contingencies={contingencies ?? []}
          today={todayInSantoDomingo()}
        />
      ) : null}
    </div>
  );
}
