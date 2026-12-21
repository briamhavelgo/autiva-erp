"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import {
  findSupplierByDocument,
  parseQuickSupplier,
  quickSupplierErrorMessage,
  toQuickSupplier,
  type QuickSupplierResult
} from "@/lib/supplier-quick-create";

// Crea un proveedor sin salir del formulario que lo necesita (nueva cuenta por pagar, factura de gasto 606).
// Editar o eliminar proveedores sigue en Compras. Solo finanzas y los roles de Finanzas llegan a estas pantallas;
// ventas sigue creándolos desde Compras con `createSupplierAction`.
export const createSupplierQuickAction = withPermission("finance.suppliers", async (formData, dealerId): Promise<QuickSupplierResult> => {
  const parsed = parseQuickSupplier({
    name: formData.get("name") ?? "",
    document_type: formData.get("document_type") ?? "",
    document: formData.get("document") ?? "",
    phone: formData.get("phone") ?? "",
    email: formData.get("email") ?? ""
  });
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();

  // La base no tiene un índice único por documento (hay datos viejos con el RNC escrito de varias formas), así que el
  // aviso de duplicado compara los números sin guiones.
  const { data: withDocument, error: lookupError } = await supabase
    .from("suppliers")
    .select("id, name, rnc")
    .eq("dealer_id", dealerId)
    .not("rnc", "is", null)
    .limit(5000);
  if (lookupError) return { error: "No se pudo comprobar si el proveedor ya existe" };
  const duplicate = findSupplierByDocument(withDocument ?? [], parsed.data.document);
  if (duplicate) {
    return { error: `Ya existe un proveedor con ese documento: ${duplicate.name}`, existing: toQuickSupplier(duplicate) };
  }

  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      dealer_id: dealerId,
      name: parsed.data.name,
      rnc: parsed.data.document,
      phone: parsed.data.phone,
      email: parsed.data.email
    })
    .select("id, name, rnc")
    .maybeSingle();
  if (error || !data) return { error: quickSupplierErrorMessage(error, "No se pudo crear el proveedor") };

  await logAudit({
    action: "create",
    entity: "supplier",
    entityId: data.id,
    meta: { from: "quick_create", document_type: parsed.data.documentType },
    dealerId
  });
  revalidatePath("/finance");
  revalidatePath("/ncf/606/new");
  revalidatePath("/purchases");
  return { success: "Proveedor creado", supplier: toQuickSupplier(data) };
}) as unknown as (prev: QuickSupplierResult, formData: FormData) => Promise<QuickSupplierResult>;
