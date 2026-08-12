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

function toNull(v: string | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

export const createCustomerAction = withPermission("customers", async (formData: FormData, dealerId: string) => {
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

export const updateCustomerAction = withPermission("customers", async (formData: FormData, dealerId: string) => {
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

export const deleteCustomerAction = withPermission("customers", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  if (!customerId) return { error: "Cliente requerido" };
  const supabase = await createSupabaseServerClient();
  const { count, error: checkError } = await supabase.from("sale_orders").select("id", { count: "exact", head: true }).eq("customer_id", customerId).eq("dealer_id", dealerId);
  if (checkError) return { error: "No se pudo validar las referencias del cliente" };
  if ((count ?? 0) > 0) return { error: "No se puede eliminar: el cliente tiene ventas asociadas" };
  const { error } = await supabase.from("customers").delete().eq("id", customerId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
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

export const verifyCustomerDocumentsAction = withPermission("customers", async (formData: FormData, dealerId: string) => {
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

export const updateCustomerSatisfactionAction = withPermission("customers", async (formData: FormData, dealerId: string) => {
  const customerId = String(formData.get("customer_id") ?? "");
  const rating = String(formData.get("rating") ?? "5");
  const feedback = String(formData.get("feedback") ?? "");
  if (!customerId) return { error: "Cliente requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase.from("customers").select("notes").eq("id", customerId).eq("dealer_id", dealerId).single();
  if (!current) return { error: "Cliente no encontrado" };

  const timestamp = new Date().toLocaleDateString("es-DO");
  const postSaleEntry = `[Post-Venta ${timestamp} - Calificación: ${rating}/5★] ${feedback}`;
  const updatedNotes = current.notes ? `${current.notes}\n${postSaleEntry}` : postSaleEntry;

  const { error } = await supabase.from("customers").update({
    notes: updatedNotes
  }).eq("id", customerId).eq("dealer_id", dealerId);

  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "customer_satisfaction", entityId: customerId, dealerId });
  revalidatePath(`/customers/${customerId}`);
  return { success: "Calificación y encuesta post-venta registradas" };
});

