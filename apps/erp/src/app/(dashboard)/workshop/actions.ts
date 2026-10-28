"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import type { ActionResult } from "@/lib/use-toast-action";
import { withPermission } from "@/lib/server-action";
import { syncRepairOrderCost } from "@/lib/vehicle-costs-sync";

export const createRepairOrderAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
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
  if (data) {
    // Service/mechanic do not own inventory writes; the permission check above
    // authorizes only the status change.
    await createSupabaseAdminClient()
      .from("vehicles")
      .update({ status: "in_repair" })
      .eq("id", vehicleId)
      .eq("dealer_id", dealerId);
  }
  await logAudit({ action: "create", entity: "repair_order", entityId: data?.id, dealerId });
  revalidatePath("/workshop");
  revalidatePath("/inventory");
  return { success: "Orden de reparación abierta" };
});

export const addRepairItemAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const unitPrice = Math.max(0, Number(formData.get("cost") ?? 0));
  const qty = Math.max(1, Math.floor(Number(formData.get("qty") ?? 1) || 1));
  const amount = Math.round(unitPrice * qty * 100) / 100;
  const rawItemType = String(formData.get("item_type") ?? "general").trim();
  const itemType = ["labor", "part", "general"].includes(rawItemType) ? rawItemType : "general";
  const currency = String(formData.get("currency") ?? "DOP") as "DOP" | "USD";
  if (!orderId || !description) return { error: "Orden y descripción requeridos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("repair_order_items").insert({
    dealer_id: dealerId,
    repair_order_id: orderId,
    item_type: itemType,
    description,
    qty,
    unit_price: unitPrice,
    amount,
    currency
  });
  if (error) return { error: error.message };

  const { data: items } = await supabase
    .from("repair_order_items")
    .select("item_type, amount")
    .eq("repair_order_id", orderId)
    .eq("dealer_id", dealerId);
  if (items) {
    const labor = items.filter((item) => item.item_type === "labor").reduce((sum, item) => sum + Number(item.amount), 0);
    const totalItems = items.reduce((sum, item) => sum + Number(item.amount), 0);
    await supabase.from("repair_orders").update({
      labor_cost: Math.round(labor * 100) / 100,
      parts_cost: Math.max(0, Math.round((totalItems - labor) * 100) / 100),
      total: Math.round(totalItems * 100) / 100
    }).eq("id", orderId).eq("dealer_id", dealerId);
  }

  await syncRepairOrderCost(createSupabaseAdminClient(), dealerId, orderId);
  revalidatePath("/workshop");
  revalidatePath("/inventory");
  return { success: "Partida agregada" };
});

export const assignMechanicAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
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
});

export const setRepairStatusAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  const status = String(formData.get("status") ?? "") as "received" | "in_progress" | "ready" | "delivered" | "cancelled";
  if (!orderId) return { error: "Orden requerida" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("repair_orders").update({ status }).eq("id", orderId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await syncRepairOrderCost(createSupabaseAdminClient(), dealerId, orderId);
  await logAudit({ action: "status_change", entity: "repair_order", entityId: orderId, dealerId });
  revalidatePath("/workshop");
  revalidatePath("/inventory");
  return { success: "Estado actualizado" };
});
