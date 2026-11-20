import { createHash } from "node:crypto";
import type { Json } from "@autiva/database";
import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";

export interface TemplateVersionRecord {
  id: string;
  template_id: string;
  status: string;
  effective_from: string | null;
  variables: Record<string, unknown>;
  file_path?: string;
  mime?: string | null;
  version_no?: number;
}

export interface TemplateRecord {
  code: string;
  status: string;
  scope?: string;
  fulfillment_mode?: string;
}

export interface ArtifactRecord {
  id: string;
  dealer_id: string;
  sale_order_id: string;
  document_code: string;
  version_no: number;
  request_id: string;
  file_path: string;
  file_name: string;
  mime: string;
  size: number;
  sha256: string;
  snapshot: Record<string, unknown>;
  generated_at: string;
}

export interface CreateArtifactInput {
  dealer_id: string;
  sale_order_id: string;
  document_code: string;
  template_version_id: string;
  request_id: string;
  file_path: string;
  file_name: string;
  mime: string;
  size: number;
  sha256: string;
  snapshot: Record<string, unknown>;
  generated_by: string;
}

export interface ArtifactStore {
  getTemplateVersion(dealerId: string, versionId: string): Promise<TemplateVersionRecord | null>;
  getTemplate(dealerId: string, templateId: string): Promise<TemplateRecord | null>;
  findApprovedTemplateVersion(dealerId: string, documentCode: string): Promise<TemplateVersionRecord | null>;
  findArtifactByRequest(dealerId: string, requestId: string): Promise<ArtifactRecord | null>;
  findLatestArtifact(dealerId: string, saleOrderId: string, documentCode: string): Promise<ArtifactRecord | null>;
  downloadArtifact(path: string): Promise<Uint8Array>;
  uploadArtifact(path: string, bytes: Uint8Array, mime: string): Promise<void>;
  createArtifact(input: CreateArtifactInput): Promise<ArtifactRecord>;
}

export interface GenerateArtifactInput {
  store: ArtifactStore;
  dealerId: string;
  actorId: string;
  saleOrderId: string;
  documentCode: string;
  templateVersionId: string;
  requestId: string;
  data: Record<string, unknown>;
  requiredVariables: string[];
  render: () => Promise<Uint8Array>;
  now?: Date;
}

export async function generateSaleDocumentArtifact(input: GenerateArtifactInput): Promise<ArtifactRecord> {
  const existing = await input.store.findArtifactByRequest(input.dealerId, input.requestId);
  if (existing) return existing;

  const version = await input.store.getTemplateVersion(input.dealerId, input.templateVersionId);
  if (!version) throw new Error("Versión de plantilla no encontrada.");
  const template = await input.store.getTemplate(input.dealerId, version.template_id);
  if (!template) throw new Error("Plantilla no encontrada.");

  const today = (input.now ?? new Date()).toISOString().slice(0, 10);
  if (template.status !== "active" || version.status !== "approved") {
    throw new Error("La plantilla debe estar aprobada y vigente.");
  }
  if (!version.effective_from || version.effective_from > today) {
    throw new Error("La plantilla aún no está vigente.");
  }
  if (template.code !== input.documentCode) {
    throw new Error("La plantilla no corresponde al documento solicitado.");
  }

  const missing = input.requiredVariables.filter((key) => {
    const value = input.data[key];
    return value === null || value === undefined || (typeof value === "string" && value.trim() === "");
  });
  if (missing.length > 0) throw new Error(`Faltan variables requeridas: ${missing.join(", ")}`);

  const bytes = new Uint8Array(await input.render());
  if (bytes.length === 0) throw new Error("El documento generado está vacío.");

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const filePath = `${input.dealerId}/generated/${input.saleOrderId}/${input.documentCode}/${input.requestId}.pdf`;
  try {
    await input.store.uploadArtifact(filePath, bytes, "application/pdf");
  } catch {
    throw new Error("No se pudo almacenar el documento generado.");
  }

  return input.store.createArtifact({
    dealer_id: input.dealerId,
    sale_order_id: input.saleOrderId,
    document_code: input.documentCode,
    template_version_id: input.templateVersionId,
    request_id: input.requestId,
    file_path: filePath,
    file_name: `${input.documentCode}-${input.requestId}.pdf`,
    mime: "application/pdf",
    size: bytes.length,
    sha256,
    snapshot: input.data,
    generated_by: input.actorId
  });
}

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export function createSupabaseArtifactStore(admin: AdminClient): ArtifactStore {
  return {
    async getTemplateVersion(dealerId, versionId) {
      const { data } = await admin
        .from("document_template_versions")
        .select("id, template_id, status, effective_from, variables, file_path, mime, version_no")
        .eq("id", versionId)
        .or(`dealer_id.eq.${dealerId},dealer_id.is.null`)
        .maybeSingle();
      return data ? { ...data, variables: (data.variables ?? {}) as Record<string, unknown> } : null;
    },
    async getTemplate(dealerId, templateId) {
      const { data } = await admin
        .from("document_templates")
        .select("code, status, scope, fulfillment_mode")
        .eq("id", templateId)
        .or(`dealer_id.eq.${dealerId},scope.eq.global`)
        .maybeSingle();
      return data ?? null;
    },
    async findApprovedTemplateVersion(dealerId, documentCode) {
      const { data: dealerTemplate } = await admin
        .from("document_templates")
        .select("id")
        .eq("dealer_id", dealerId)
        .eq("code", documentCode)
        .eq("status", "active")
        .maybeSingle();
      if (dealerTemplate) {
        const { data } = await admin
          .from("document_template_versions")
          .select("id, template_id, status, effective_from, variables, file_path, mime, version_no")
          .eq("dealer_id", dealerId)
          .eq("template_id", dealerTemplate.id)
          .eq("status", "approved")
          .is("retired_at", null)
          .order("version_no", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (data) return { ...data, variables: (data.variables ?? {}) as Record<string, unknown> };
      }

      const { data: globalTemplate } = await admin
        .from("document_templates")
        .select("id")
        .eq("scope", "global")
        .is("dealer_id", null)
        .eq("code", documentCode)
        .eq("status", "active")
        .maybeSingle();
      if (!globalTemplate) return null;

      const { data } = await admin
        .from("document_template_versions")
          .select("id, template_id, status, effective_from, variables, file_path, mime, version_no")
        .is("dealer_id", null)
        .eq("template_id", globalTemplate.id)
        .eq("status", "approved")
        .is("retired_at", null)
        .order("version_no", { ascending: false })
        .limit(1)
        .maybeSingle();
      return data ? { ...data, variables: (data.variables ?? {}) as Record<string, unknown> } : null;
    },
    async findArtifactByRequest(dealerId, requestId) {
      const { data } = await admin
        .from("sale_document_artifacts")
        .select("*")
        .eq("dealer_id", dealerId)
        .eq("request_id", requestId)
        .maybeSingle();
      return (data as ArtifactRecord | null) ?? null;
    },
    async findLatestArtifact(dealerId, saleOrderId, documentCode) {
      const { data } = await admin
        .from("sale_document_artifacts")
        .select("*")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", saleOrderId)
        .eq("document_code", documentCode)
        .order("version_no", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data as ArtifactRecord | null) ?? null;
    },
    async downloadArtifact(path) {
      const { data, error } = await admin.storage.from("documents").download(path);
      if (error || !data) throw error ?? new Error("No se pudo descargar el artefacto documental.");
      return new Uint8Array(await data.arrayBuffer());
    },
    async uploadArtifact(path, bytes, mime) {
      const { error } = await admin.storage.from("documents").upload(path, bytes, { contentType: mime, upsert: true });
      if (error) throw error;
    },
    async createArtifact(input) {
      const { data: id, error } = await admin.rpc("create_sale_document_artifact", {
        p_dealer_id: input.dealer_id,
        p_actor_id: input.generated_by,
        p_sale_order_id: input.sale_order_id,
        p_document_code: input.document_code,
        p_template_version_id: input.template_version_id,
        p_request_id: input.request_id,
        p_file_path: input.file_path,
        p_file_name: input.file_name,
        p_mime: input.mime,
        p_size: input.size,
        p_sha256: input.sha256,
        p_snapshot: input.snapshot as Json
      });
      if (error || !id) throw error ?? new Error("No se pudo registrar el artefacto documental.");
      const { data: artifact, error: readError } = await admin
        .from("sale_document_artifacts")
        .select("*")
        .eq("dealer_id", input.dealer_id)
        .eq("id", id)
        .single();
      if (readError || !artifact) throw readError ?? new Error("No se pudo leer el artefacto documental.");
      return artifact as ArtifactRecord;
    }
  };
}
