"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@eltanque/database";
import { currentDealerId, logAudit } from "@eltanque/auth";
import type { ActionResult } from "@/lib/use-toast-action";

export async function createRepairOrderAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };

  const supabase = await createSupabaseServerClient();
  const { count } = await supabase.from("repair_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
  const { data, error } = await supabase
    .from("repair_orders")
    .insert({
      dealer_id: dealerId,
      vehicle_id: vehicleId,
      ro_no: `RO-${String((count ?? 0) + 1).padStart(5, "0")}`,
      status: "received",
      diagnosis: String(formData.get("description") ?? "").trim() || null
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  if (data) await supabase.from("vehicles").update({ status: "in_repair" }).eq("id", vehicleId);
  await logAudit({ action: "create", entity: "repair_order", entityId: data?.id, dealerId });
  revalidatePath("/workshop");
  revalidatePath("/inventory");
  return { success: "Orden de reparación abierta" };
}

export async function addRepairItemAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const amount = Number(formData.get("cost") ?? 0);
  const itemType = String(formData.get("item_type") ?? "general").trim() || "general";
  const currency = String(formData.get("currency") ?? "DOP") as "DOP" | "USD";
  if (!orderId || !description) return { error: "Orden y descripción requeridos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("repair_order_items").insert({
    dealer_id: dealerId,
    repair_order_id: orderId,
    item_type: itemType,
    description,
    qty: 1,
    unit_price: amount,
    amount,
    currency
  });
  if (error) return { error: error.message };
  revalidatePath("/workshop");
  return { success: "Partida agregada" };
}

export async function assignMechanicAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const orderId = String(formData.get("order_id") ?? "");
  const mechanicId = String(formData.get("mechanic_id") ?? "");
  if (!orderId || !mechanicId) return { error: "Orden y mecánico requeridos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("repair_order_mechanics")
    .insert({ dealer_id: dealerId, repair_order_id: orderId, mechanic_id: mechanicId });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "repair_order", entityId: orderId, dealerId });
  return { success: "Mecánico asignado" };
}

export async function setRepairStatusAction(formData: FormData): Promise<void> {
  const dealerId = await currentDealerId();
  if (!dealerId) return;
  const orderId = String(formData.get("order_id") ?? "");
  const status = String(formData.get("status") ?? "") as "received" | "in_progress" | "ready" | "delivered" | "cancelled";
  if (!orderId) return;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("repair_orders").update({ status }).eq("id", orderId).eq("dealer_id", dealerId);
  if (error) return;
  await logAudit({ action: "status_change", entity: "repair_order", entityId: orderId, dealerId });
  revalidatePath("/workshop");
}
