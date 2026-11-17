"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { validateDocumentFile } from "@/lib/document-files";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";

export const uploadSaleDocumentAction = withPermission("sales", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };
  const saleDocumentCode = String(formData.get("sale_document_code") ?? "");
  if (!Object.prototype.hasOwnProperty.call(SALE_DOCUMENT_LABELS, saleDocumentCode)) {
    return { error: "Selecciona un tipo de documento de venta válido." };
  }

  const file = formData.get("file") as File | null;
  if (!file || file.size === 0) return { error: "Debe seleccionar un archivo para subir" };

  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("sale_orders")
    .select("id")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) return { error: "Orden no encontrada" };

  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const validationError = validateDocumentFile({ name: file.name, type: file.type, size: file.size, bytes: head });
  if (validationError) return { error: validationError };

  const admin = createSupabaseAdminClient();
  const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const storagePath = `${dealerId}/orders/${orderId}/${Date.now()}-${cleanFileName}`;
  const { error: uploadError } = await admin.storage
    .from("documents")
    .upload(storagePath, file, { contentType: file.type, upsert: false });
  if (uploadError) return { error: `Error al subir archivo: ${uploadError.message}` };

  const title = String(formData.get("title") ?? "").trim() || file.name;
  const { data, error } = await admin
    .from("documents")
    .insert({
      dealer_id: dealerId,
      sale_order_id: orderId,
      sale_document_code: saleDocumentCode,
      name: title,
      category: "venta",
      file_path: storagePath,
      mime: file.type,
      size: file.size,
      uploaded_by: userId
    })
    .select("id, version")
    .single();

  if (error || !data) {
    await admin.storage.from("documents").remove([storagePath]);
    return { error: error?.message ?? "No se pudo registrar el documento." };
  }

  await logAudit({
    action: "create",
    entity: "sale_document",
    entityId: data.id,
    meta: { order_id: orderId, sale_document_code: saleDocumentCode, version: data.version },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  return { success: data.version > 1 ? `Documento agregado como versión ${data.version}; la anterior queda en el histórico.` : "Documento agregado" };
});
