import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logDeniedDgii606Download } from "@/lib/dgii-606-download-audit";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const receipt = request.nextUrl.searchParams.get("kind") === "receipt";
  const entity = receipt ? "dgii_606_receipt" : "dgii_606_report_file";
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    await logDeniedDgii606Download({
      dealerId: session?.profile?.dealer_id ?? null,
      actorId: session?.user.id ?? null,
      entity,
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
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity, entityId: id, reason: "missing_permission" });
    return NextResponse.json({ error: "No tienes permiso para descargar el expediente 606." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const supabase = await createSupabaseServerClient();
  const { data: report } = await supabase.from("supplier_tax_606_reports")
    .select("id, period, file_path, receipt_file_path")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const path = receipt ? report?.receipt_file_path : report?.file_path;
  if (!report || !path) {
    await logDeniedDgii606Download({ dealerId, actorId: session.user.id, entity, entityId: id, reason: "not_found_or_out_of_scope" });
    return NextResponse.json({ error: "No se encontró el archivo del expediente 606." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const adminSupabase = createSupabaseAdminClient();
  const { data: file, error } = await adminSupabase.storage.from("tax-documents").download(path);
  if (error || !file) return NextResponse.json({ error: "No se pudo recuperar el archivo privado." }, { status: 500, headers: { "Cache-Control": "private, no-store" } });

  const extension = receipt ? path.split(".").at(-1)?.toLowerCase() ?? "pdf" : "txt";
  const contentType = receipt
    ? extension === "png" ? "image/png" : extension === "jpg" ? "image/jpeg" : "application/pdf"
    : "text/plain; charset=utf-8";
  const filename = receipt ? `constancia_606_${report.period}.${extension}` : `DGII_F_606_${report.period}.TXT`;
  await logAudit({ action: "custom", entity: receipt ? "dgii_606_receipt" : "dgii_606_report_file", entityId: id, meta: { event: "download" }, dealerId });
  return new NextResponse(await file.arrayBuffer(), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store"
    }
  });
}