"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseSupplierProfile } from "@/lib/supplier-profile";
import { findSupplierByDocument } from "@/lib/supplier-quick-create";
import type { ActionResult } from "@/lib/use-toast-action";

// Edita la ficha fiscal y de pago de un proveedor. Los datos bancarios van en su propia tabla, que solo leen y escriben los
// roles con acceso a finanzas (la base lo impone con RLS).
export const updateSupplierProfileAction = withPermission("finance.suppliers", async (formData: FormData, dealerId: string, userId: string): Promise<ActionResult> => {
  const raw: Record<string, string> = {};
  for (const [key, value] of formData.entries()) if (typeof value === "string") raw[key] = value;

  const supplierId = (raw.supplier_id ?? "").trim();
  if (!z.string().uuid().safeParse(supplierId).success) return { error: "Proveedor no encontrado" };
  const name = (raw.name ?? "").trim();
  if (name.length < 2) return { error: "Escribe el nombre del proveedor (mínimo 2 letras)" };
  if (name.length > 120) return { error: "El nombre no puede superar 120 caracteres" };

  const parsed = parseSupplierProfile(raw);
  if (!parsed.ok) return { error: parsed.error };
  const profile = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("suppliers")
    .select("id, is_foreign")
    .eq("id", supplierId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (currentError || !current) return { error: "El proveedor no existe en este concesionario" };

  // Ser del exterior lo decide la residencia fiscal (país del 609), que se maneja en Compras: aquí solo debe coincidir.
  if (profile.supplierType === "foreign" && !current.is_foreign) {
    return { error: "Para marcarlo del exterior, márcalo como no residente en Compras (lleva el país del 609)" };
  }
  if (profile.supplierType !== "foreign" && current.is_foreign) {
    return { error: "Es un proveedor no residente: su tipo es «Del exterior». Cámbialo desde Compras" };
  }

  if (profile.document) {
    const { data: withDocument, error: lookupError } = await supabase
      .from("suppliers")
      .select("id, name, rnc")
      .eq("dealer_id", dealerId)
      .neq("id", supplierId)
      .not("rnc", "is", null)
      .limit(5000);
    if (lookupError) return { error: "No se pudo comprobar si el documento ya existe" };
    const duplicate = findSupplierByDocument(withDocument ?? [], profile.document);
    if (duplicate) return { error: `Ya existe otro proveedor con ese documento: ${duplicate.name}` };
  }

  const { error } = await supabase
    .from("suppliers")
    .update({
      name,
      ...(!current.is_foreign ? { rnc: profile.document, document_type: profile.documentType } : {}),
      supplier_type: profile.supplierType,
      contact_name: profile.contactName,
      phone: profile.phone,
      phone_secondary: profile.phoneSecondary,
      email: profile.email,
      address: profile.address,
      payment_terms_days: profile.paymentTermsDays,
      default_expense_type: profile.defaultExpenseType,
      itbis_retention_pct: profile.itbisRetentionPct,
      isr_retention_type: profile.isrRetentionType,
      is_active: profile.isActive
    })
    .eq("id", supplierId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.code === "42501" ? "Tu rol no puede editar proveedores" : "No se pudo guardar la ficha del proveedor" };

  // Datos bancarios: se guardan, se reemplazan o se quitan si se dejan vacíos.
  if (profile.bank) {
    const { error: bankError } = await supabase.from("supplier_bank_accounts").upsert({
      supplier_id: supplierId,
      dealer_id: dealerId,
      bank_name: profile.bank.bankName,
      account_number: profile.bank.accountNumber,
      account_type: profile.bank.accountType,
      updated_at: new Date().toISOString(),
      updated_by: userId
    }, { onConflict: "supplier_id" });
    if (bankError) return { error: "La ficha se guardó, pero no se pudieron guardar los datos bancarios" };
  } else {
    const { error: deleteError } = await supabase.from("supplier_bank_accounts").delete().eq("supplier_id", supplierId).eq("dealer_id", dealerId);
    if (deleteError) return { error: "La ficha se guardó, pero no se pudieron quitar los datos bancarios" };
  }

  await logAudit({
    action: "update",
    entity: "supplier",
    entityId: supplierId,
    meta: { from: "supplier_profile", is_active: profile.isActive, has_bank: Boolean(profile.bank) },
    dealerId
  });
  revalidatePath("/finance/suppliers");
  revalidatePath(`/finance/suppliers/${supplierId}`);
  revalidatePath("/finance");
  revalidatePath("/finance/expenses/new");
  revalidatePath("/impuestos/606/new");
  return { success: profile.isActive ? "Ficha del proveedor guardada" : "Ficha guardada: el proveedor queda inactivo y no se ofrece en documentos nuevos" };
});
