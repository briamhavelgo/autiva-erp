"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type Currency } from "@autiva/database";
import { currentDealerId, logAudit } from "@autiva/auth";
import { isValidCountryCode } from "@/lib/dgii-609-catalog";

export interface ActionResult {
  error?: string;
  success?: string;
}

function toNull(v: string | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

export async function createSupplierAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const name = String(formData.get("name") ?? "");
  if (name.trim().length < 2) return { error: "Nombre requerido" };
  const isForeign = formData.get("is_foreign") === "on";
  const countryCode = String(formData.get("country_code") ?? "").trim();
  if (isForeign && !isValidCountryCode(countryCode)) return { error: "Selecciona el país del proveedor no residente" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      dealer_id: dealerId,
      name,
      rnc: toNull(String(formData.get("rnc") ?? "")),
      phone: toNull(String(formData.get("phone") ?? "")),
      email: toNull(String(formData.get("email") ?? "")),
      is_auction: formData.get("is_auction") === "on",
      is_dealer: formData.get("is_dealer") === "on",
      is_foreign: isForeign,
      country_code: isForeign ? countryCode : null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "supplier", entityId: data.id, dealerId });
  revalidatePath("/purchases");
  return { success: "Proveedor creado" };
}

export async function updateSupplierAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supplierId = String(formData.get("supplier_id") ?? "");
  if (!supplierId) return { error: "Proveedor no encontrado" };
  const name = String(formData.get("name") ?? "");
  if (name.trim().length < 2) return { error: "Nombre requerido" };
  const isForeign = formData.get("is_foreign") === "on";
  const countryCode = String(formData.get("country_code") ?? "").trim();
  if (isForeign && !isValidCountryCode(countryCode)) return { error: "Selecciona el país del proveedor no residente" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("suppliers")
    .update({
      name,
      rnc: toNull(String(formData.get("rnc") ?? "")),
      phone: toNull(String(formData.get("phone") ?? "")),
      email: toNull(String(formData.get("email") ?? "")),
      is_auction: formData.get("is_auction") === "on",
      is_dealer: formData.get("is_dealer") === "on",
      is_foreign: isForeign,
      country_code: isForeign ? countryCode : null
    })
    .eq("id", supplierId)
    .eq("dealer_id", dealerId)
    .select("id")
    .single();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar el proveedor" };
  await logAudit({ action: "update", entity: "supplier", entityId: supplierId, dealerId });
  revalidatePath("/purchases");
  return { success: "Proveedor actualizado" };
}

export async function createPurchaseOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supplierId = String(formData.get("supplier_id") ?? "");
  const total = Number(formData.get("total") ?? 0);
  const currency = String(formData.get("currency") ?? "USD") as Currency;
  const dealerInvoiceNo = toNull(String(formData.get("dealer_invoice_no") ?? ""));
  if (!supplierId) return { error: "Proveedor requerido" };
  if (total <= 0) return { error: "Total inválido" };

  const rawItbis = formData.get("itbis");
  let itbis = rawItbis !== null && rawItbis !== "" ? Number(rawItbis) : 0;
  if ((rawItbis === null || rawItbis === "") && dealerInvoiceNo) {
    itbis = Math.round((total / 1.18 * 0.18) * 100) / 100;
  }
  const subtotal = Math.round((total - itbis) * 100) / 100;

  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("purchase_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
  const { data, error } = await supabase
    .from("purchase_orders")
    .insert({
      dealer_id: dealerId,
      po_no: `PO-${String((count ?? 0) + 1).padStart(5, "0")}`,
      supplier_id: supplierId,
      status: "placed",
      subtotal,
      itbis,
      total,
      currency,
      dealer_invoice_no: dealerInvoiceNo,
      placed_at: new Date().toISOString()
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "purchase_order", entityId: data.id, dealerId });
  revalidatePath("/purchases");
  return { success: "Orden de compra creada" };
}

export async function createAuctionAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("auctions")
    .insert({
      dealer_id: dealerId,
      venue: String(formData.get("venue") ?? "Copart"),
      external_id: toNull(String(formData.get("external_id") ?? "")),
      lot_number: toNull(String(formData.get("lot_number") ?? "")),
      status: "pending",
      bid_amount: Number(formData.get("bid_amount") ?? 0) || null,
      currency: (String(formData.get("currency") ?? "USD") || "USD") as Currency,
      auction_date: toNull(String(formData.get("auction_date") ?? "")) ?? undefined
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "auction", entityId: data.id, dealerId });
  revalidatePath("/purchases");
  return { success: "Subasta registrada" };
}

export async function createConsignmentAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const ownerName = String(formData.get("owner_name") ?? "");
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!ownerName || !vehicleId) return { error: "Datos incompletos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("consignments")
    .insert({
      dealer_id: dealerId,
      vehicle_id: vehicleId,
      owner_name: ownerName,
      owner_phone: toNull(String(formData.get("owner_phone") ?? "")),
      commission_rate: Number(formData.get("commission_rate") ?? 10) || 10,
      sell_by: toNull(String(formData.get("sell_by") ?? "")) ?? undefined
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  if (data) {
    await supabase.from("vehicles").update({ status: "consigned" }).eq("id", vehicleId);
  }
  await logAudit({ action: "create", entity: "consignment", entityId: data?.id, dealerId });
  revalidatePath("/purchases");
  revalidatePath("/inventory");
  return { success: "Consignación registrada" };
}
