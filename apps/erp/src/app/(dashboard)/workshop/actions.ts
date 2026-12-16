"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseWorkshopForm, WORKSHOP_CATALOG_ROLES } from "@/lib/workshops";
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

// ----------------------------- catálogo de talleres -----------------------------
// Solo quien administra el taller (owner, admin, manager y service) edita el catálogo; coincide con la política RLS de `workshops`.
const CATALOG_OPTIONS = { roles: [...WORKSHOP_CATALOG_ROLES] };

function workshopDbError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "Ya existe un taller con ese nombre.";
  if (error.code === "23503") return "La sucursal indicada no existe.";
  return error.message;
}

export const createWorkshopAction = withPermission("workshop", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = parseWorkshopForm(Object.fromEntries(formData));
  if (!parsed.ok) return { error: parsed.error };
  const w = parsed.value;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("workshops")
    .insert({
      dealer_id: dealerId,
      name: w.name,
      kind: w.kind,
      contact_name: w.contactName,
      phone: w.phone,
      email: w.email,
      address: w.address,
      specialty: w.specialty,
      notes: w.notes,
      branch_id: w.branchId,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: workshopDbError(error) };
  await logAudit({ action: "create", entity: "workshop", entityId: data.id, meta: { name: w.name, kind: w.kind }, dealerId });
  revalidatePath("/workshop");
  return { success: "Taller creado" };
}, CATALOG_OPTIONS);

export const updateWorkshopAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
  const workshopId = String(formData.get("workshop_id") ?? "");
  if (!workshopId) return { error: "Taller requerido" };
  const parsed = parseWorkshopForm(Object.fromEntries(formData));
  if (!parsed.ok) return { error: parsed.error };
  const w = parsed.value;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("workshops")
    .update({
      name: w.name,
      kind: w.kind,
      contact_name: w.contactName,
      phone: w.phone,
      email: w.email,
      address: w.address,
      specialty: w.specialty,
      notes: w.notes,
      branch_id: w.branchId
    })
    .eq("id", workshopId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: workshopDbError(error) };
  if (!data) return { error: "Taller no encontrado" };
  await logAudit({ action: "update", entity: "workshop", entityId: workshopId, meta: { name: w.name, kind: w.kind }, dealerId });
  revalidatePath("/workshop");
  return { success: "Taller actualizado" };
}, CATALOG_OPTIONS);

export const setWorkshopActiveAction = withPermission("workshop", async (formData: FormData, dealerId: string) => {
  const workshopId = String(formData.get("workshop_id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!workshopId) return { error: "Taller requerido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("workshops")
    .update({ is_active: active })
    .eq("id", workshopId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: workshopDbError(error) };
  if (!data) return { error: "Taller no encontrado" };
  await logAudit({ action: "status_change", entity: "workshop", entityId: workshopId, meta: { is_active: active }, dealerId });
  revalidatePath("/workshop");
  return { success: active ? "Taller activado" : "Taller desactivado" };
}, CATALOG_OPTIONS);
