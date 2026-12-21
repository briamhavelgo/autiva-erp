import { NextResponse } from "next/server";
import { getSession, logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { getPermissions } from "@/lib/user-permissions";
import { FINANCE_ATTACHMENTS_BUCKET } from "@/lib/transaction-attachments";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session?.profile.dealer_id || !(await getPermissions()).has("finance.view")) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ error: "Identificador inválido" }, { status: 400 });
  }

  const dealerId = session.profile.dealer_id;
  const supabase = await createSupabaseServerClient();

  const { data: attachment, error } = await supabase
    .from("transaction_attachments")
    .select("id, file_path, file_name, transaction_id")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();

  if (error || !attachment) {
    return NextResponse.json({ error: "Soporte no encontrado" }, { status: 404 });
  }

  const { data: signed, error: signError } = await supabase.storage
    .from(FINANCE_ATTACHMENTS_BUCKET)
    .createSignedUrl(attachment.file_path, 60);

  if (signError || !signed?.signedUrl) {
    return NextResponse.json({ error: "No se pudo generar el enlace" }, { status: 500 });
  }

  await logAudit({
    action: "custom",
    entity: "transaction_attachment",
    entityId: attachment.id,
    dealerId,
    meta: { event: "download", transaction_id: attachment.transaction_id },
  });

  return NextResponse.redirect(signed.signedUrl, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
