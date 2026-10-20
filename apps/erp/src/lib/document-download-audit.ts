import "server-only";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";

type DenialReason = "no_active_dealer" | "missing_permission" | "not_found_or_out_of_scope" | "artifact_missing";

export async function logDeniedDocumentDownload(input: {
  dealerId: string | null;
  actorId: string | null;
  documentId: string;
  reason: DenialReason;
}) {
  try {
    await createSupabaseAdminClient().from("audit_logs").insert({
      dealer_id: input.dealerId,
      actor_id: input.actorId,
      action: "custom",
      entity: "dealer_document",
      entity_id: input.documentId,
      meta: { event: "download_denied", reason: input.reason }
    });
  } catch {
    console.error("No se pudo registrar el intento de descarga de documento denegado.");
  }
}
