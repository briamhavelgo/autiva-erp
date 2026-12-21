import { z } from "zod";
import { getPermissions } from "@/lib/user-permissions";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";

export const runtime = "nodejs";

const NO_STORE = { "Cache-Control": "private, no-store" };

/** Descarga la evidencia del conduce firmado. Lee con la sesión del usuario: la política de storage aísla por dealer. */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("inventory.view")) {
    return new Response("No autorizado", { status: 403, headers: NO_STORE });
  }
  if (!z.uuid().safeParse(id).success) {
    return new Response("Conduce no encontrado", { status: 404, headers: NO_STORE });
  }
  const supabase = await createSupabaseServerClient();
  const { data: exit } = await supabase
    .from("vehicle_exits")
    .select("signed_file_path, signed_file_name")
    .eq("id", id)
    .eq("dealer_id", session.profile.dealer_id!)
    .maybeSingle();
  if (!exit?.signed_file_path) return new Response("Este conduce no tiene un archivo firmado.", { status: 404, headers: NO_STORE });

  const { data: file, error } = await supabase.storage.from("conduce-signed").download(exit.signed_file_path);
  if (error || !file) return new Response("No se pudo recuperar el archivo firmado.", { status: 500, headers: NO_STORE });

  const filename = (exit.signed_file_name ?? "conduce-firmado").replace(/[^A-Za-z0-9._-]+/g, "_");
  return new Response(await file.arrayBuffer(), {
    headers: {
      "Content-Type": file.type || "application/octet-stream",
      "Content-Disposition": `inline; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      ...NO_STORE
    }
  });
}
