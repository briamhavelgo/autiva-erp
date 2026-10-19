import "server-only";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";

type DenialReason = "no_active_dealer" | "missing_permission" | "not_found_or_out_of_scope" | "not_eligible" | "artifact_missing" | "artifact_integrity";

export async function logDeniedDgii606Download(input: {
  dealerId: string | null;
  actorId: string | null;
  entity: "supplier_tax_document_source" | "supplier_withholding_certificate" | "dgii_606_report_file" | "dgii_606_receipt" | "dgii_607_report_file" | "dgii_607_receipt" | "dgii_608_report_file" | "dgii_608_receipt" | "dgii_609_report_file" | "dgii_609_receipt";
  entityId: string;
  reason: DenialReason;
}) {
  try {
    const { error } = await createSupabaseAdminClient().from("audit_logs").insert({
      dealer_id: input.dealerId,
      actor_id: input.actorId,
      action: "custom",
      entity: input.entity,
      entity_id: input.entityId,
      meta: { event: "download_denied", reason: input.reason }
    });

    if (error) console.error("No se pudo registrar el intento de descarga DGII (606/607) denegado.");
  } catch {
    console.error("No se pudo registrar el intento de descarga DGII (606/607) denegado.");
  }
}
