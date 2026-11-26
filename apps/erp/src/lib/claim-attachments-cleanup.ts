import "server-only";

import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logEvent } from "@/lib/logger";

const BUCKET = "claim-attachments";
const PAGE_SIZE = 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export async function purgeOrphanClaimAttachments(dealerScope: string): Promise<number> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: attachments, error: attachmentsError } = await admin
      .from("post_sale_claim_attachments")
      .select("file_path")
      .eq("dealer_id", dealerScope);
    if (attachmentsError) throw attachmentsError;

    const attachedPaths = new Set((attachments ?? []).map((attachment) => attachment.file_path));
    const storage = admin.storage.from(BUCKET);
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
      logEvent("info", "claim_attachment_cleanup_completed", { dealerId: dealerScope, deleted: 0 });
      return 0;
    }

    const { error } = await storage.remove(orphanPaths);
    if (error) throw error;
    logEvent("info", "claim_attachment_cleanup_completed", { dealerId: dealerScope, deleted: orphanPaths.length });
    return orphanPaths.length;
  } catch (error) {
    logEvent("error", "claim_attachment_cleanup_failed", {
      dealerId: dealerScope,
      message: error instanceof Error ? error.message : "unknown"
    });
    return 0;
  }
}
