import { createHash } from "node:crypto";
import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { GLOBAL_DOCUMENT_CATALOG } from "./document-process-rules";
import { extractTemplateVariables } from "./document-template-studio-shared";
import { GLOBAL_TEMPLATE_SOURCES } from "./global-template-sources.generated";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

/** Marca las versiones creadas por esta carga, para distinguirlas de borradores subidos a mano. */
export const CATALOG_CHANGE_NOTE = "Carga inicial del catálogo base desde docs/plantillas-ventas";

export interface GlobalCatalogLoadResult {
  /** Plantillas del catálogo creadas en esta carga (no existían). */
  templatesCreated: number;
  /** Plantillas ya registradas cuyo modo (generable, pendiente de formato…) cambió en el catálogo y se actualizó. */
  templatesUpdated: number;
  /** Versiones maestras subidas y aprobadas en esta carga. */
  versionsApproved: number;
  /** Plantillas que ya tenían una versión aprobada y no se tocaron. */
  alreadyApproved: number;
  /** Plantillas sin formato fuente (solo se registran, no tienen versión). */
  withoutSource: number;
  /** Códigos de plantillas con un borrador subido a mano: no se tocan hasta que se apruebe o retire. */
  skippedManualDrafts: string[];
  /** Errores por plantilla; una falla no detiene las demás. */
  errors: { code: string; message: string }[];
}

/**
 * Carga en el catálogo global las plantillas maestras de `docs/plantillas-ventas`:
 * registra cada plantilla, sube su texto al bucket `documents` y aprueba la versión
 * como el SuperAdmin `actorId`.
 *
 * Es idempotente: no toca plantillas que ya tienen una versión aprobada (por ejemplo,
 * una que el SuperAdmin ya editó o subió a mano) ni las que tienen un borrador subido a mano
 * (se informan en `skippedManualDrafts`), y se puede repetir sin duplicar nada.
 */
export async function loadGlobalTemplateCatalog(input: {
  admin: AdminClient;
  actorId: string;
  /** Fecha de vigencia (AAAA-MM-DD) de las versiones aprobadas. */
  effectiveFrom: string;
}): Promise<GlobalCatalogLoadResult> {
  const { admin, actorId, effectiveFrom } = input;
  const result: GlobalCatalogLoadResult = {
    templatesCreated: 0,
    templatesUpdated: 0,
    versionsApproved: 0,
    alreadyApproved: 0,
    withoutSource: 0,
    skippedManualDrafts: [],
    errors: []
  };

  for (const def of GLOBAL_DOCUMENT_CATALOG) {
    try {
      const { data: existing, error: lookupError } = await admin
        .from("document_templates")
        .select("id, fulfillment_mode")
        .eq("scope", "global")
        .is("dealer_id", null)
        .eq("code", def.code)
        .maybeSingle();
      if (lookupError) throw new Error(lookupError.message);

      let templateId = existing?.id;
      if (existing && existing.fulfillment_mode !== def.fulfillmentMode) {
        // Un formato que antes estaba pendiente y ahora tiene fuente (o al revés) debe reflejarlo en la base:
        // el generador de PDF y las reglas de cumplimiento leen el modo de esta fila, no del catálogo en código.
        const { error: modeError } = await admin
          .from("document_templates")
          .update({ fulfillment_mode: def.fulfillmentMode })
          .eq("id", existing.id);
        if (modeError) throw new Error(modeError.message);
        result.templatesUpdated += 1;
      }
      if (!templateId) {
        const { data: created, error: insertError } = await admin
          .from("document_templates")
          .insert({
            dealer_id: null,
            scope: "global",
            code: def.code,
            name: def.name,
            document_type: def.family,
            family: def.family,
            parent_code: def.parentCode,
            variant_code: def.variantCode,
            process_code: def.processCode,
            fulfillment_mode: def.fulfillmentMode,
            status: "draft",
            created_by: actorId
          })
          .select("id")
          .single();
        if (insertError || !created) throw new Error(insertError?.message ?? "No se pudo crear la plantilla");
        templateId = created.id;
        result.templatesCreated += 1;
      }

      const content = def.fileName ? GLOBAL_TEMPLATE_SOURCES[def.fileName] : undefined;
      if (def.fulfillmentMode === "pending_content" || !def.fileName || content === undefined) {
        result.withoutSource += 1;
        continue;
      }

      const { data: approved, error: approvedError } = await admin
        .from("document_template_versions")
        .select("id")
        .is("dealer_id", null)
        .eq("template_id", templateId)
        .eq("status", "approved")
        .is("retired_at", null)
        .maybeSingle();
      if (approvedError) throw new Error(approvedError.message);
      if (approved) {
        result.alreadyApproved += 1;
        continue;
      }

      // Un borrador de una carga interrumpida se reemplaza; uno subido a mano por el SuperAdmin
      // (cualquier otro `change_note`) no se toca: la plantilla se salta y se informa.
      const { data: drafts, error: draftsError } = await admin
        .from("document_template_versions")
        .select("id, file_path, change_note")
        .is("dealer_id", null)
        .eq("template_id", templateId)
        .eq("status", "draft");
      if (draftsError) throw new Error(draftsError.message);
      const pendingDrafts = drafts ?? [];
      if (pendingDrafts.some((draft) => draft.change_note !== CATALOG_CHANGE_NOTE)) {
        result.skippedManualDrafts.push(def.code);
        continue;
      }
      if (pendingDrafts.length > 0) {
        const { error: cleanupError } = await admin
          .from("document_template_versions")
          .delete()
          .is("dealer_id", null)
          .eq("template_id", templateId)
          .eq("status", "draft")
          .eq("change_note", CATALOG_CHANGE_NOTE);
        if (cleanupError) throw new Error(cleanupError.message);
        // Mejor esfuerzo: si el archivo no se puede borrar solo queda un huérfano en Storage.
        const orphanPaths = pendingDrafts.map((draft) => draft.file_path).filter(Boolean);
        if (orphanPaths.length > 0) await admin.storage.from("documents").remove(orphanPaths);
      }

      const { data: latest, error: latestError } = await admin
        .from("document_template_versions")
        .select("version_no")
        .is("dealer_id", null)
        .eq("template_id", templateId)
        .order("version_no", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestError) throw new Error(latestError.message);
      const versionNo = (latest?.version_no ?? 0) + 1;

      const buffer = Buffer.from(content, "utf8");
      const storagePath = `global/templates/${def.code}/v${versionNo}.md`;
      const { error: uploadError } = await admin.storage.from("documents").upload(storagePath, buffer, {
        contentType: "text/plain",
        upsert: true
      });
      if (uploadError) throw new Error(`Subida a Storage: ${uploadError.message}`);

      const { data: version, error: versionError } = await admin
        .from("document_template_versions")
        .insert({
          dealer_id: null,
          template_id: templateId,
          version_no: versionNo,
          status: "draft",
          file_path: storagePath,
          file_name: `${def.code}-v${versionNo}.md`,
          mime: "text/plain",
          size: buffer.length,
          sha256: createHash("sha256").update(buffer).digest("hex"),
          variables: { required: extractTemplateVariables(content) },
          change_note: CATALOG_CHANGE_NOTE,
          custodian: "Catálogo Global Autiva",
          modality: def.defaultModality,
          required_phase: def.stage,
          signers: def.requiredSigners,
          annexes: [],
          approval_evidence: "Carga y aprobación del catálogo base por el SuperAdmin",
          created_by: actorId
        })
        .select("id")
        .single();
      if (versionError || !version) {
        await admin.storage.from("documents").remove([storagePath]);
        throw new Error(versionError?.message ?? "No se pudo crear la versión");
      }

      const { error: approveError } = await admin.rpc("admin_approve_global_template_version", {
        p_version_id: version.id,
        p_actor_id: actorId,
        p_effective_from: effectiveFrom
      });
      if (approveError) throw new Error(approveError.message);
      result.versionsApproved += 1;
    } catch (error) {
      result.errors.push({ code: def.code, message: error instanceof Error ? error.message : String(error) });
    }
  }

  return result;
}
