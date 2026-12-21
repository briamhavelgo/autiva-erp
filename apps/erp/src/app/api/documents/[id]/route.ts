import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { logDeniedDocumentDownload } from "@/lib/document-download-audit";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    await logDeniedDocumentDownload({
      dealerId: session?.profile?.dealer_id ?? null,
      actorId: session?.user.id ?? null,
      documentId: id,
      reason: "no_active_dealer"
    });
    const target = !session
      ? new URL("/login", request.url)
      : new URL(session.dealer?.status === "suspended" || !session.profile?.is_active ? "/suspended" : "/setup", request.url);
    return NextResponse.redirect(target, { headers: { "Cache-Control": "private, no-store" } });
  }

  const dealerId = session.dealer.id;
  const supabase = await createSupabaseServerClient();
  const { data: document, error } = await supabase
    .from("documents")
    .select("id, file_path, sale_order_id, sale_document_code, version")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error || !document) {
    await logDeniedDocumentDownload({ dealerId, actorId: session.user.id, documentId: id, reason: "not_found_or_out_of_scope" });
    return NextResponse.json({ error: "No se encontró el documento." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const canViewOfficeDocument = permissions.has("branches.view");
  const canViewSaleDocument = document.sale_order_id !== null && permissions.has("sales.view");
  if (!canViewOfficeDocument && !canViewSaleDocument) {
    await logDeniedDocumentDownload({ dealerId, actorId: session.user.id, documentId: id, reason: "missing_permission" });
    return NextResponse.json({ error: "No tienes permiso para ver este documento." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const storagePath = document.file_path?.startsWith("http")
    ? document.file_path.match(/\/documents\/(.+)$/)?.[1] ?? null
    : document.file_path;
  if (!storagePath) {
    await logDeniedDocumentDownload({ dealerId, actorId: session.user.id, documentId: id, reason: "artifact_missing" });
    return NextResponse.json({ error: "Este documento no tiene archivo adjunto." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const { data, error: signedUrlError } = await supabase.storage.from("documents").createSignedUrl(decodeURIComponent(storagePath), 60);
  if (signedUrlError || !data?.signedUrl) {
    return NextResponse.json({ error: "No se pudo abrir el documento." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });
  }

  // Solo identificadores y tipo: sin nombre del archivo ni datos del cliente.
  await logAudit({
    action: "custom",
    entity: "dealer_document",
    entityId: id,
    meta: {
      event: "download",
      ...(document.sale_order_id ? { order_id: document.sale_order_id, sale_document_code: document.sale_document_code, version: document.version } : {})
    },
    dealerId
  });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "private, no-store" } });
}
