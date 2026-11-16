import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { PageHeader } from "@/components/page-header";
import { canViewModule } from "@/lib/permissions";
import { DocumentTemplatesClient } from "./document-templates-client";

export default async function DocumentTemplatesPage() {
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "settings")) notFound();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const [{ data: templates }, { data: versions }] = await Promise.all([
    supabase.from("document_templates").select("id, code, name, document_type, status").eq("dealer_id", dealerId).order("name"),
    supabase
      .from("document_template_versions")
      .select("id, template_id, version_no, status, file_name, sha256, effective_from, created_at")
      .eq("dealer_id", dealerId)
      .order("version_no", { ascending: false })
  ]);

  return (
    <div className="space-y-6">
      <PageHeader title="Plantillas documentales" description="Registro versionado de modelos y artefactos privados; la aprobación legal D sigue pendiente" />
      <DocumentTemplatesClient
        templates={(templates ?? []).map((template) => ({
          id: template.id,
          code: template.code,
          name: template.name,
          documentType: template.document_type,
          status: template.status,
          versions: (versions ?? [])
            .filter((version) => version.template_id === template.id)
            .map((version) => ({
              id: version.id,
              versionNo: version.version_no,
              status: version.status,
              fileName: version.file_name,
              sha256: version.sha256,
              effectiveFrom: version.effective_from
            }))
        }))}
      />
    </div>
  );
}
