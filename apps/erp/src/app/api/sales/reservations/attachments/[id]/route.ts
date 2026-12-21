import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";

const NO_STORE = { "Cache-Control": "private, no-store" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Descarga autorizada del comprobante de depósito de una reserva: valida sesión, dealer y módulo, y entrega un
// enlace firmado de 60 s.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session) return NextResponse.redirect(new URL("/login", request.url), { headers: NO_STORE });
  if (!session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    return NextResponse.json({ error: "Sin permisos para este concesionario" }, { status: 403, headers: NO_STORE });
  }
  if (!permissions.has("sales.view")) {
    return NextResponse.json({ error: "No tienes permiso para ver las reservas." }, { status: 403, headers: NO_STORE });
  }
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "No se encontró el archivo." }, { status: 404, headers: NO_STORE });

  const dealerId = session.dealer.id;
  const supabase = await createSupabaseServerClient();
  const { data: attachment, error } = await supabase
    .from("vehicle_reservation_attachments")
    .select("id, reservation_id, file_path")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error || !attachment) {
    await logAudit({ action: "custom", entity: "vehicle_reservation_attachment", entityId: id, dealerId, meta: { event: "download_denied" } });
    return NextResponse.json({ error: "No se encontró el archivo." }, { status: 404, headers: NO_STORE });
  }

  const { data, error: signedError } = await supabase.storage.from("reservation-deposits").createSignedUrl(attachment.file_path, 60);
  if (signedError || !data?.signedUrl) {
    return NextResponse.json({ error: "No se pudo abrir el archivo." }, { status: 500, headers: NO_STORE });
  }

  await logAudit({
    action: "custom", entity: "vehicle_reservation_attachment", entityId: id, dealerId,
    meta: { event: "download", reservation_id: attachment.reservation_id }
  });
  return NextResponse.redirect(data.signedUrl, { headers: NO_STORE });
}
