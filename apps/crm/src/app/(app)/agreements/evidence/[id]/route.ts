import { NextResponse, type NextRequest } from "next/server";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { canAccessCRM } from "@/lib/permissions";

const NO_STORE = { "Cache-Control": "private, no-store" };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Descarga autorizada de la evidencia: valida sesión, plan y dealer, y entrega un enlace firmado de 60 s.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login", request.url), { headers: NO_STORE });
  if (!session.profile?.is_active || !session.dealer || session.dealer.status === "suspended") {
    return NextResponse.json({ error: "Sin permisos para el CRM" }, { status: 403, headers: NO_STORE });
  }
  if (!canAccessCRM(session.profile.role, session.dealer.plan)) {
    return NextResponse.json({ error: "Sin permisos para el CRM" }, { status: 403, headers: NO_STORE });
  }
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "No se encontró la evidencia." }, { status: 404, headers: NO_STORE });

  const dealerId = session.dealer.id;
  const supabase = await createSupabaseServerClient();
  const { data: evidence, error } = await supabase
    .from("sale_agreement_evidence")
    .select("id, agreement_id, file_path")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error || !evidence) {
    await logAudit({ action: "custom", entity: "sale_agreement_evidence", entityId: id, dealerId, meta: { event: "download_denied" } });
    return NextResponse.json({ error: "No se encontró la evidencia." }, { status: 404, headers: NO_STORE });
  }

  const { data, error: signedError } = await supabase.storage.from("agreement-evidence").createSignedUrl(evidence.file_path, 60);
  if (signedError || !data?.signedUrl) {
    return NextResponse.json({ error: "No se pudo abrir el archivo." }, { status: 500, headers: NO_STORE });
  }

  await logAudit({ action: "custom", entity: "sale_agreement_evidence", entityId: id, dealerId, meta: { event: "download", agreement_id: evidence.agreement_id } });
  return NextResponse.redirect(data.signedUrl, { headers: NO_STORE });
}
