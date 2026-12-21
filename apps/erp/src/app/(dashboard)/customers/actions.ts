"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, encryptPii, piiHash } from "@autiva/database";
import { currentDealerId, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { verifyCustomerDocuments } from "@/lib/document-verification";

export interface ActionResult {
  error?: string;
  success?: string;
}

const customerSchema = z.object({
  full_name: z.string().min(2, "Nombre requerido"),
  is_company: z.coerce.boolean().optional(),
  cedula: z.string().regex(/^\d{11}$/, "La cédula debe tener exactamente 11 dígitos numéricos").or(z.literal("")).optional(),
  rnc: z.string().regex(/^\d{9}$/, "El RNC debe tener exactamente 9 dígitos numéricos").or(z.literal("")).optional(),
  email: z.string().email("Email inválido").or(z.literal("")).optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  notes: z.string().optional()
});

function toNull(v: string | null | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

export const createCustomerAction = withPermission("customers.create", async (formData: FormData, dealerId: string) => {
  const parsed = customerSchema.safeParse({
    full_name: formData.get("full_name"),
    is_company: formData.get("is_company") === "on",
    cedula: String(formData.get("cedula") || "").replace(/\D/g, ""),
    rnc: String(formData.get("rnc") || "").replace(/\D/g, ""),
    email: formData.get("email"),
    phone: String(formData.get("phone") || "").replace(/\D/g, ""),
    address: formData.get("address"),
    notes: formData.get("notes")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  let cedulaEnc: { ciphertext: string; hash: string } | null = null;
  let rncEnc: { ciphertext: string; hash: string } | null = null;

  try {
    if (d.cedula) cedulaEnc = encryptPii(d.cedula);
    if (d.rnc) rncEnc = encryptPii(d.rnc);
  } catch (e) {
    return { error: `PII_KEY no configurada: ${(e as Error).message}` };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customers")
    .insert({
      dealer_id: dealerId,
      full_name: d.full_name,
      is_company: Boolean(d.is_company),
      cedula_enc: cedulaEnc?.ciphertext ?? null,
      cedula_hash: cedulaEnc?.hash ?? null,
      rnc_enc: rncEnc?.ciphertext ?? null,
      rnc_hash: rncEnc?.hash ?? null,
      email: toNull(d.email),
      phone: toNull(d.phone),
      address: toNull(d.address),
      notes: toNull(d.notes)
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  try {
    await verifyCustomerDocuments(supabase, data.id);
  } catch {
    // La creación del cliente no depende de la disponibilidad del proveedor externo.
  }
  await logAudit({ action: "create", entity: "customer", entityId: data.id, dealerId });
  revalidatePath("/customers");
  redirect(`/customers/${data.id}`);
});

async function parseCustomerForm(formData: FormData) {
  return customerSchema.safeParse({
    full_name: formData.get("full_name"),
    is_company: formData.get("is_company") === "on",
    cedula: String(formData.get("cedula") || "").replace(/\D/g, ""),
    rnc: String(formData.get("rnc") || "").replace(/\D/g, ""),
    email: formData.get("email"),
    phone: String(formData.get("phone") || "").replace(/\D/g, ""),
    address: formData.get("address"),
    notes: formData.get("notes")
  });
}

export const updateCustomerAction = withPermission("customers.edit", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  if (!customerId) return { error: "Cliente requerido" };
  const parsed = await parseCustomerForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  try {
    const supabase = await createSupabaseServerClient();
    const cedula = d.cedula ? encryptPii(d.cedula) : null;
    const rnc = d.rnc ? encryptPii(d.rnc) : null;
    const { error } = await supabase.from("customers").update({
      full_name: d.full_name, is_company: Boolean(d.is_company),
      cedula_enc: cedula?.ciphertext ?? null, cedula_hash: cedula?.hash ?? null,
      rnc_enc: rnc?.ciphertext ?? null, rnc_hash: rnc?.hash ?? null,
      cedula_verified: false, rnc_verified: false, email: toNull(d.email),
      phone: toNull(d.phone), address: toNull(d.address), notes: toNull(d.notes)
    }).eq("id", customerId).eq("dealer_id", dealerId);
    if (error) return { error: error.message };
    await logAudit({ action: "update", entity: "customer", entityId: customerId, dealerId });
    revalidatePath(`/customers/${customerId}`);
    revalidatePath("/customers");
    return { success: "Cliente actualizado" };
  } catch (e) {
    return { error: `PII_KEY no configurada: ${(e as Error).message}` };
  }
});

export const deleteCustomerAction = withPermission("customers.delete", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  if (!customerId) return { error: "Cliente requerido" };
  const supabase = await createSupabaseServerClient();
  const { count: orderCount, error: checkError } = await supabase.from("sale_orders").select("id", { count: "exact", head: true }).eq("customer_id", customerId).eq("dealer_id", dealerId);
  if (checkError) return { error: "No se pudo validar las referencias del cliente" };
  if ((orderCount ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene ventas asociadas" };
  const { count: claimsCount, error: claimsError } = await supabase
    .from("post_sale_claims")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customerId)
    .eq("dealer_id", dealerId);
  if (claimsError) return { error: "No se pudo validar las referencias del cliente" };
  if ((claimsCount ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene reclamaciones post-venta registradas" };
  const { count: attachmentsCount, error: attachmentsError } = await supabase
    .from("customer_attachments")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customerId)
    .eq("dealer_id", dealerId);
  if (attachmentsError) return { error: "No se pudo validar las referencias del cliente" };
  if ((attachmentsCount ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene documentos adjuntos; retíralos primero" };
  // La Norma 02-2018 de la DGII (art. 33) obliga a conservar el expediente de debida diligencia 10 años.
  const { count: kycCount, error: kycError } = await supabase
    .from("customer_kyc_profiles")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customerId)
    .eq("dealer_id", dealerId);
  if (kycError) return { error: "No se pudo validar las referencias del cliente" };
  if ((kycCount ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene una ficha de Conozca su Cliente, que se conserva 10 años" };
  const { count: relatedCount, error: relatedError } = await supabase
    .from("customer_related_persons")
    .select("id", { count: "exact", head: true })
    .eq("customer_id", customerId)
    .eq("dealer_id", dealerId);
  if (relatedError) return { error: "No se pudo validar las referencias del cliente" };
  if ((relatedCount ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene representantes o beneficiarios finales registrados" };
  const { error } = await supabase.from("customers").delete().eq("id", customerId).eq("dealer_id", dealerId);
  if (error) {
    if (error.code === "23503") return { error: "No se puede eliminar: el cliente tiene registros vinculados (facturas, cobros o reclamaciones)" };
    return { error: error.message };
  }
  await logAudit({ action: "delete", entity: "customer", entityId: customerId, dealerId });
  revalidatePath("/customers");
  redirect("/customers");
});

/** Búsqueda de cliente por cédula exacta usando hash (nunca envía el plaintext a la BD). */
export async function findCustomerByCedula(cedula: string) {
  const dealerId = await currentDealerId();
  if (!dealerId) return null;
  const hash = piiHash(cedula);
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase
    .from("customers")
    .select("id, full_name")
    .eq("dealer_id", dealerId)
    .eq("cedula_hash", hash)
    .maybeSingle();
  return data;
}

export const verifyCustomerDocumentsAction = withPermission("customers.verify_documents", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  if (!customerId) return { error: "Cliente requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: customer } = await supabase.from("customers").select("id").eq("id", customerId).eq("dealer_id", dealerId).maybeSingle();
  if (!customer) return { error: "Cliente no encontrado" };

  try {
    await verifyCustomerDocuments(supabase, customerId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : "No se pudo verificar el cliente" };
  }
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
  return { success: "Documentos validados" };
});

export const updateCustomerSatisfactionAction = withPermission("customers.edit", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  const rating = Number(formData.get("rating") ?? 0);
  const feedback = String(formData.get("feedback") ?? "").trim();
  const warrantyStatus = String(formData.get("warranty_status") ?? "none");
  const warrantyNotes = String(formData.get("warranty_notes") ?? "").trim();
  if (!customerId) return { error: "Cliente requerido" };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "La calificación debe estar entre 1 y 5" };
  if (!["none", "active", "expired"].includes(warrantyStatus)) return { error: "Estado de garantía inválido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("customers")
    .update({
      satisfaction_rating: rating,
      satisfaction_comment: feedback || null,
      satisfaction_updated_at: new Date().toISOString(),
      warranty_status: warrantyStatus,
      warranty_notes: warrantyNotes || null
    })
    .eq("id", customerId)
    .eq("dealer_id", dealerId)
    .select("id")
    .single();

  if (error || !data) return { error: error?.message ?? "Cliente no encontrado" };
  await logAudit({ action: "update", entity: "customer_satisfaction", entityId: customerId, dealerId });
  revalidatePath(`/customers/${customerId}`);
  return { success: "Encuesta y garantía post-venta registradas" };
});

export const importCustomersAction = withPermission("customers.import", async (formData: FormData, dealerId: string) => {
  const rawPayload = formData.get("payload");
  if (!rawPayload) return { error: "No se proporcionaron datos de importación." };

  let parsedPayload: { rows: any[]; options?: { upsertDuplicates?: boolean; defaultBranchId?: string } };
  try {
    parsedPayload = JSON.parse(String(rawPayload));
  } catch {
    return { error: "Formato de carga inválido." };
  }

  const { rows, options = {} } = parsedPayload;
  if (!Array.isArray(rows) || rows.length === 0) {
    return { error: "El archivo no contiene registros para importar." };
  }

  const supabase = await createSupabaseServerClient();

  // Get default branch if not specified
  let branchId = options.defaultBranchId || null;
  if (!branchId) {
    const { data: branches } = await supabase
      .from("branches")
      .select("id")
      .eq("dealer_id", dealerId)
      .limit(1);
    branchId = branches?.[0]?.id || null;
  }

  // Get existing customers for this dealer
  const { data: existingCustomers } = await supabase
    .from("customers")
    .select("id, full_name, cedula_hash, rnc_hash, email, phone")
    .eq("dealer_id", dealerId);

  const existingByCedulaHash = new Map<string, string>();
  const existingByRncHash = new Map<string, string>();
  const existingByName = new Map<string, string>();

  (existingCustomers ?? []).forEach((c) => {
    if (c.cedula_hash) existingByCedulaHash.set(c.cedula_hash, c.id);
    if (c.rnc_hash) existingByRncHash.set(c.rnc_hash, c.id);
    if (c.full_name) existingByName.set(c.full_name.trim().toLowerCase(), c.id);
  });

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const errors: Array<{ row: number; message: string }> = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 1;
    const fullName = String(row.full_name || "").trim();

    if (!fullName) {
      failed++;
      errors.push({ row: rowNumber, message: "Nombre o razón social requerido." });
      continue;
    }

    const cleanCedula = row.cedula ? String(row.cedula).replace(/\D/g, "") : null;
    const cleanRnc = row.rnc ? String(row.rnc).replace(/\D/g, "") : null;

    let cedulaEnc: { ciphertext: string; hash: string } | null = null;
    let rncEnc: { ciphertext: string; hash: string } | null = null;

    try {
      if (cleanCedula) cedulaEnc = encryptPii(cleanCedula);
      if (cleanRnc) rncEnc = encryptPii(cleanRnc);
    } catch (e) {
      failed++;
      errors.push({ row: rowNumber, message: `Error al cifrar documentos PII: ${(e as Error).message}` });
      continue;
    }

    // Match duplicate by cedula hash, rnc hash, or name
    let matchedId: string | undefined;
    if (cedulaEnc?.hash && existingByCedulaHash.has(cedulaEnc.hash)) {
      matchedId = existingByCedulaHash.get(cedulaEnc.hash);
    } else if (rncEnc?.hash && existingByRncHash.has(rncEnc.hash)) {
      matchedId = existingByRncHash.get(rncEnc.hash);
    } else if (!cleanCedula && !cleanRnc && existingByName.has(fullName.toLowerCase())) {
      matchedId = existingByName.get(fullName.toLowerCase());
    }

    if (matchedId) {
      if (options.upsertDuplicates) {
        const updatePayload: Record<string, any> = {
          full_name: fullName,
          is_company: Boolean(row.is_company),
          email: toNull(row.email),
          phone: toNull(row.phone ? String(row.phone).replace(/\D/g, "") : null),
          address: toNull(row.address),
          notes: toNull(row.notes)
        };

        if (cedulaEnc) {
          updatePayload.cedula_enc = cedulaEnc.ciphertext;
          updatePayload.cedula_hash = cedulaEnc.hash;
        }
        if (rncEnc) {
          updatePayload.rnc_enc = rncEnc.ciphertext;
          updatePayload.rnc_hash = rncEnc.hash;
        }

        const { error: updateError } = await supabase
          .from("customers")
          .update(updatePayload as never)
          .eq("id", matchedId)
          .eq("dealer_id", dealerId);

        if (updateError) {
          failed++;
          errors.push({ row: rowNumber, message: `Error al actualizar cliente '${fullName}': ${updateError.message}` });
        } else {
          updated++;
          try {
            await verifyCustomerDocuments(supabase, matchedId);
          } catch {
            // Document verification fallback
          }
        }
      } else {
        skipped++;
      }
      continue;
    }

    // Insert new customer
    const insertPayload = {
      dealer_id: dealerId,
      branch_id: branchId,
      full_name: fullName,
      is_company: Boolean(row.is_company),
      cedula_enc: cedulaEnc?.ciphertext ?? null,
      cedula_hash: cedulaEnc?.hash ?? null,
      rnc_enc: rncEnc?.ciphertext ?? null,
      rnc_hash: rncEnc?.hash ?? null,
      email: toNull(row.email),
      phone: toNull(row.phone ? String(row.phone).replace(/\D/g, "") : null),
      address: toNull(row.address),
      notes: toNull(row.notes)
    };

    const { data: inserted, error: insertError } = await supabase
      .from("customers")
      .insert(insertPayload as never)
      .select("id")
      .single();

    if (insertError) {
      failed++;
      errors.push({ row: rowNumber, message: `Error al crear cliente '${fullName}': ${insertError.message}` });
    } else {
      created++;
      if (cedulaEnc?.hash) existingByCedulaHash.set(cedulaEnc.hash, inserted.id);
      if (rncEnc?.hash) existingByRncHash.set(rncEnc.hash, inserted.id);
      existingByName.set(fullName.toLowerCase(), inserted.id);

      try {
        await verifyCustomerDocuments(supabase, inserted.id);
      } catch {
        // Document verification fallback
      }
    }
  }

  await logAudit({
    action: "create",
    entity: "customer",
    dealerId,
    meta: {
      action_type: "bulk_import",
      total: rows.length,
      created,
      updated,
      skipped,
      failed
    }
  });

  revalidatePath("/customers");

  const summaryMsg = `Importación completada: ${created} creados, ${updated} actualizados, ${skipped} omitidos${failed > 0 ? `, ${failed} fallidos` : ""}.`;
  return {
    success: summaryMsg
  };
});


