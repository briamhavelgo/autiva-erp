import { notFound, redirect } from "next/navigation";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { PageHeader } from "@/components/page-header";
import { extractDocxText } from "@/lib/document-template-studio";
import { TemplateWordEditor, type EditorTemplateVersionMeta } from "../../template-word-editor";

function isEditableFile(fileName: string, mime: string | null): boolean {
  return (
    mime === "text/markdown" ||
    mime === "text/plain" ||
    mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    /\.(md|txt|docx)$/i.test(fileName)
  );
}

export default async function EditDocumentTemplatePage({
  params,
  searchParams
}: {
  params: Promise<{ templateId: string }>;
  searchParams: Promise<{ versionId?: string }>;
}) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("settings.view")) redirect("/");
  const dealerId = session.profile.dealer_id;
  if (!dealerId) redirect("/");

  const { templateId } = await params;
  const { versionId } = await searchParams;

  const supabase = await createSupabaseServerClient();
  const [{ data: isSuperadminData }, { data: template }] = await Promise.all([
    supabase.rpc("is_superadmin"),
    supabase
      .from("document_templates")
      .select("id, scope, dealer_id, code, name, document_type, family, process_code, fulfillment_mode, status")
      .eq("id", templateId)
      .or(`scope.eq.global,dealer_id.eq.${dealerId}`)
      .maybeSingle()
  ]);
  if (!template) notFound();

  const isSuperadmin = Boolean(isSuperadminData);
  if (template.scope === "global" && !isSuperadmin) {
    const { data: existingOverride } = await supabase
      .from("document_templates")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("scope", "dealer")
      .eq("code", template.code)
      .neq("status", "retired")
      .maybeSingle();
    if (existingOverride) {
      redirect(`/settings/documents/${existingOverride.id}/edit`);
    }
  }
  const canEdit = permissions.has("settings.document_templates");

  const { data: rawVersions } = await supabase
    .from("document_template_versions")
    .select("id, version_no, status, file_path, file_name, mime, custodian, modality, required_phase, signers, annexes")
    .eq("template_id", template.id)
    .or(template.scope === "global" ? "dealer_id.is.null" : `dealer_id.eq.${dealerId}`)
    .order("version_no", { ascending: false });

  const versions = rawVersions ?? [];
  const selectedVersion =
    (versionId ? versions.find((v) => v.id === versionId) : null) ??
    versions.find((v) => isEditableFile(v.file_name, v.mime)) ??
    versions[0] ??
    null;

  let initialContent =
    template.fulfillment_mode === "pending_content"
      ? `# ${template.name}\n\nEste formulario está marcado como **Pendiente de formato fuente**. No publiques contenido inventado; carga el formato oficial cuando esté disponible.`
      : `# ${template.name}\n\nCliente: {{customer_name}} ({{customer_document}})\nVehículo: {{vehicle_make}} {{vehicle_model}} · VIN: {{vehicle_vin}}\nPrecio: {{sale_currency}} {{sale_price}}\nTotal: {{sale_currency}} {{total_amount}}\n`;

  if (selectedVersion && isEditableFile(selectedVersion.file_name, selectedVersion.mime)) {
    const admin = createSupabaseAdminClient();
    const { data: blob } = await admin.storage.from("documents").download(selectedVersion.file_path);
    if (blob) {
      const isDocx =
        selectedVersion.mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
        /\.docx$/i.test(selectedVersion.file_name);
      const extracted = isDocx ? extractDocxText(new Uint8Array(await blob.arrayBuffer())) : await blob.text();
      if (extracted.trim()) initialContent = extracted;
    }
  }

  const versionMetas: EditorTemplateVersionMeta[] = versions.map((v) => ({
    id: v.id,
    versionNo: v.version_no,
    status: v.status,
    fileName: v.file_name,
    custodian: v.custodian,
    modality: v.modality,
    requiredPhase: v.required_phase,
    signers: Array.isArray(v.signers) ? v.signers.map(String) : [],
    annexes: Array.isArray(v.annexes) ? v.annexes.map(String) : []
  }));
  const initialMeta = selectedVersion ? versionMetas.find((v) => v.id === selectedVersion.id) ?? null : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Editor de documento · ${template.name}`}
        description={
          template.scope === "global"
            ? isSuperadmin
              ? `Catálogo Global (SuperAdmin) · Código ${template.code}`
              : `Base global (${template.code}) · Al guardar se creará una versión personalizada para tu concesionario sin afectar a otros dealers.`
            : `Plantilla personalizada de tu concesionario · Código ${template.code}`
        }
      />
      <TemplateWordEditor
        key={`${template.id}-${selectedVersion?.id ?? "new"}`}
        canEdit={canEdit}
        template={{
          id: template.id,
          code: template.code,
          name: template.name,
          documentType: template.document_type,
          status: template.status
        }}
        versions={versionMetas}
        selectedVersionId={selectedVersion?.id ?? null}
        initialContent={initialContent}
        initialMeta={initialMeta}
      />
    </div>
  );
}
