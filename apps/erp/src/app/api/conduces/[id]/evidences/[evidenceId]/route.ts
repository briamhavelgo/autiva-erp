import { z } from "zod";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { getPermissions } from "@/lib/user-permissions";
import { EXIT_EVIDENCE_BUCKET } from "@/lib/vehicle-exit-evidences";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Descarga una foto del conduce. Lee con la sesión del usuario: la política de storage aísla por dealer. */
export async function GET(_request: Request, context: { params: Promise<{ id: string; evidenceId: string }> }) {
  const { id, evidenceId } = await context.params;
  const session = await requireActiveDealer();
  if (!(await getPermissions()).has("inventory.view")) {
    return new Response("No autorizado", { status: 403, headers: NO_STORE });
  }
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(evidenceId).success) {
    return new Response("Foto no encontrada", { status: 404, headers: NO_STORE });
  }
  const supabase = await createSupabaseServerClient();
  const { data: evidence } = await supabase
    .from("vehicle_exit_evidences")
    .select("file_path, file_name, content_type")
    .eq("id", evidenceId)
    .eq("exit_id", id)
    .eq("dealer_id", session.profile.dealer_id!)
    .maybeSingle();
  if (!evidence) return new Response("Foto no encontrada", { status: 404, headers: NO_STORE });

  const { data: file, error } = await supabase.storage.from(EXIT_EVIDENCE_BUCKET).download(evidence.file_path);
  if (error || !file) return new Response("No se pudo recuperar la foto.", { status: 500, headers: NO_STORE });

  const filename = evidence.file_name.replace(/[^A-Za-z0-9._-]+/g, "_");
  return new Response(await file.arrayBuffer(), {
    headers: {
      "Content-Type": evidence.content_type,
      "Content-Disposition": `inline; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      ...NO_STORE
    }
  });
}
