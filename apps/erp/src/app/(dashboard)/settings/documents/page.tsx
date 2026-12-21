import { notFound } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { DocumentTemplatesClient } from "./document-templates-client";

function toStringList(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : [];
}

function toRequiredVariables(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return [];
  const required = (value as { required?: unknown }).required;
  return toStringList(required);
}

export default async function DocumentTemplatesPage() {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("settings.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: isSuperadminData }, { data: templates }, { data: versions }] = await Promise.all([
    supabase.rpc("is_superadmin"),
    supabase
      .from("document_templates")
      .select("id, scope, dealer_id, code, name, document_type, family, parent_code, variant_code, process_code, fulfillment_mode, status")
      .or(`scope.eq.global,dealer_id.eq.${dealerId}`)
      .order("family")
      .order("name"),
    supabase
      .from("document_template_versions")
      .select(
        "id, template_id, dealer_id, version_no, status, file_name, sha256, effective_from, custodian, modality, required_phase, signers, annexes, approval_evidence, variables, created_at"
      )
      .or(`dealer_id.is.null,dealer_id.eq.${dealerId}`)
      .order("version_no", { ascending: false })
  ]);

  const isSuperadmin = Boolean(isSuperadminData);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Catálogo de plantillas documentales"
        description={
          isSuperadmin
            ? "Modo SuperAdmin: administra las plantillas maestras globales por familia, variante y proceso operativo."
            : "Catálogo maestro global del sistema integrado con tus procesos de venta, financiamiento, entrega, trámites y recuperación."
        }
        backHref="/settings"
        backLabel="Volver a configuración"
      />
      <DocumentTemplatesClient
        isSuperadmin={isSuperadmin}
        templates={(templates ?? []).map((template) => ({
          id: template.id,
          scope: template.scope as "global" | "dealer",
          code: template.code,
          name: template.name,
          documentType: template.document_type,
          family: template.family,
          parentCode: template.parent_code,
          variantCode: template.variant_code,
          processCode: template.process_code,
          fulfillmentMode: template.fulfillment_mode as "generable" | "pending_content" | "external_evidence",
          status: template.status,
          versions: (versions ?? [])
            .filter((version) => version.template_id === template.id)
            .map((version) => ({
              id: version.id,
              versionNo: version.version_no,
              status: version.status,
              fileName: version.file_name,
              sha256: version.sha256,
              effectiveFrom: version.effective_from,
              custodian: version.custodian,
              modality: version.modality,
              requiredPhase: version.required_phase,
              signers: toStringList(version.signers),
              annexes: toStringList(version.annexes),
              approvalEvidence: version.approval_evidence,
              requiredVariables: toRequiredVariables(version.variables)
            }))
        }))}
      />
    </div>
  );
}
