import "server-only";

import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logEvent } from "@/lib/logger";

const PAGE_SIZE = 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

type AttachmentStore = {
  bucket: string;
  table: "post_sale_claim_attachments" | "customer_attachments";
  /** Prefijo de los eventos de log: <prefijo>_cleanup_completed y <prefijo>_cleanup_failed. */
  event: string;
};

const CLAIM_STORE: AttachmentStore = { bucket: "claim-attachments", table: "post_sale_claim_attachments", event: "claim_attachment" };
const CUSTOMER_STORE: AttachmentStore = { bucket: "customer-documents", table: "customer_attachments", event: "customer_attachment" };

export function purgeOrphanClaimAttachments(dealerScope: string): Promise<number> {
  return purgeOrphans(dealerScope, CLAIM_STORE);
}

export function purgeOrphanCustomerAttachments(dealerScope: string): Promise<number> {
  return purgeOrphans(dealerScope, CUSTOMER_STORE);
}

/** Borra los archivos del bucket que no tienen fila de adjunto y tienen más de 24 horas (cargas que no se completaron). */
async function purgeOrphans(dealerScope: string, store: AttachmentStore): Promise<number> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: attachments, error: attachmentsError } = await admin
      .from(store.table)
      .select("file_path")
      .eq("dealer_id", dealerScope);
    if (attachmentsError) throw attachmentsError;

    const attachedPaths = new Set((attachments ?? []).map((attachment) => attachment.file_path));
    const storage = admin.storage.from(store.bucket);
    const cutoff = Date.now() - MAX_AGE_MS;
    const folders = [dealerScope];
    const orphanPaths: string[] = [];

    while (folders.length > 0) {
      const folder = folders.pop()!;
      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data: entries, error } = await storage.list(folder, { limit: PAGE_SIZE, offset });
        if (error) throw error;
        if (!entries?.length) break;

        for (const entry of entries) {
          const path = `${folder}/${entry.name}`;
          if (entry.id === null) {
            folders.push(path);
            continue;
          }

          const timestamp = entry.created_at ?? entry.metadata?.created_at ?? entry.updated_at;
          if (timestamp && Date.parse(timestamp) < cutoff && !attachedPaths.has(path)) {
            orphanPaths.push(path);
          }
        }
        if (entries.length < PAGE_SIZE) break;
      }
    }

    if (orphanPaths.length === 0) {
      logEvent("info", `${store.event}_cleanup_completed`, { dealerId: dealerScope, deleted: 0 });
      return 0;
    }

    const { error } = await storage.remove(orphanPaths);
    if (error) throw error;
    logEvent("info", `${store.event}_cleanup_completed`, { dealerId: dealerScope, deleted: orphanPaths.length });
    return orphanPaths.length;
  } catch (error) {
    logEvent("error", `${store.event}_cleanup_failed`, {
      dealerId: dealerScope,
      message: error instanceof Error ? error.message : "unknown"
    });
    return 0;
  }
}
