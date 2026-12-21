import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { logDeniedDgii606Download } from "@/lib/dgii-606-download-audit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    await logDeniedDgii606Download({
      dealerId: session?.profile?.dealer_id ?? null,
      actorId: session?.user.id ?? null,
      entity: "supplier_tax_document_source",
      entityId: id,
      reason: "no_active_dealer"
    });
    const target = !session
      ? new URL("/login", request.url)
      : new URL(session.dealer?.status === "suspended" || !session.profile?.is_active ? "/suspended" : "/setup", request.url);
    return NextResponse.redirect(target, { headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.dealer.id;
  if (!permissions.has("ncf.supplier_tax_documents")) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: "supplier_tax_document_source", entityId: id, reason: "missing_permission" });
    return NextResponse.json({ error: "No tienes permiso para ver el soporte fiscal." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const supabase = await createSupabaseServerClient();
  const { data: document, error } = await supabase.from("supplier_tax_documents")
    .select("id, source_file_path")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error || !document) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: "supplier_tax_document_source", entityId: id, reason: "not_found_or_out_of_scope" });
    return NextResponse.json({ error: "No se encontró el soporte fiscal." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  if (!document.source_file_path) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity: "supplier_tax_document_source", entityId: id, reason: "artifact_missing" });
    return NextResponse.json({ error: "Este comprobante no tiene soporte adjunto." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error: signedUrlError } = await supabase.storage.from("tax-documents").createSignedUrl(document.source_file_path, 60);
  if (signedUrlError || !data?.signedUrl) {
    return NextResponse.json({ error: "No se pudo abrir el soporte fiscal." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  await logAudit({ action: "custom", entity: "supplier_tax_document_source", entityId: id, meta: { event: "download" }, dealerId });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}