"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type VehicleStatus } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { parseWorkshopForm, WORKSHOP_CATALOG_ROLES } from "@/lib/workshops";
import { dealerLocalToIso } from "@/lib/sale-delivery";
import { vehicleExitBlockReason, cleanExitText } from "@/lib/vehicle-exits";
import { OPEN_REPAIR_STATUSES } from "@/lib/workshop-vehicles";
import { closeVehicleExit, parseExitReturnForm } from "@/lib/exit-return";
import { isClosingRepairStatus, parseRepairOrderForm, parseTransferForm, repairOrderNeedsConduce, restoredVehicleStatus, shouldRestoreVehicleStatus, vehicleStatusBeforeRepair } from "@/lib/workshop-orders";
import { syncRepairOrderCost } from "@/lib/vehicle-costs-sync";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";

/**
 * Conduce de salida que nace de una orden de reparación. Lo escribe el servidor con el cliente de servicio porque
 * quien abre la orden (service, mechanic) no escribe en inventario; el permiso del taller autoriza solo esta salida,
 * ya validada con las mismas reglas del conduce manual. Devuelve el número del conduce o el motivo por el que no se pudo.
 */
async function registerWorkshopConduce(input: {
  dealerId: string;
  vehicle: { id: string; status: string; location: string | null };
  workshop: { id: string; name: string };
  roNo: string;
  expectedReturnAt: string | null;
}): Promise<{ conduceNo: string | null; reason: string | null }> {
  const admin = createSupabaseAdminClient();
  const { data: openExit } = await admin
    .from("vehicle_exits")
    .select("conduce_no, out_at")
    .eq("dealer_id", input.dealerId)
    .eq("vehicle_id", input.vehicle.id)
    .is("returned_at", null)
    .is("voided_at", null)
    .limit(1)
    .maybeSingle();
  const { data: sales, error: salesError } = await admin
    .from("sale_orders")
    .select("id")
    .eq("dealer_id", input.dealerId)
    .eq("vehicle_id", input.vehicle.id)
    .in("status", ["invoiced", "delivered"])
    .limit(1);
  if (salesError) return { conduceNo: null, reason: "No se pudo verificar si el vehículo tiene una venta facturada." };
  const blocked = vehicleExitBlockReason({
    status: input.vehicle.status,
    reason: "workshop",
    hasInvoicedSale: (sales?.length ?? 0) > 0,
    openExitOutAt: openExit?.out_at ?? null
  });
  if (blocked) {
    return { conduceNo: null, reason: openExit ? `El vehículo ya tiene el conduce ${openExit.conduce_no} abierto.` : blocked };
  }
  const { data: created, error } = await admin
    .from("vehicle_exits")
    .insert({
      dealer_id: input.dealerId,
      vehicle_id: input.vehicle.id,
      reason: "workshop",
      workshop_id: input.workshop.id,
      from_location: cleanExitText(input.vehicle.location),
      to_location: cleanExitText(input.workshop.name),
      expected_return_at: input.expectedReturnAt,
      notes: `Orden de reparación ${input.roNo}`
    })
    .select("conduce_no")
    .single();
  if (error) return { conduceNo: null, reason: error.message };
  return { conduceNo: created.conduce_no, reason: null };
}

export const createRepairOrderAction = withPermission("workshop.create_order", async (formData: FormData, dealerId: string) => {
  const parsed = parseRepairOrderForm(Object.fromEntries(formData));
  if (!parsed.ok) return { error: parsed.error };
  const form = parsed.value;

  const supabase = await createSupabaseServerClient();
  const { data: workshop } = form.workshopId
    ? await supabase.from("workshops").select("id, name, kind, is_active").eq("id", form.workshopId).eq("dealer_id", dealerId).maybeSingle()
    : { data: null };
  if (form.workshopId && !workshop) return { error: "Taller no encontrado" };
  if (workshop && !workshop.is_active) return { error: "El taller no está activo" };

  const expectedReturnAt = form.expectedReturn ? dealerLocalToIso(form.expectedReturn) : null;
  if (form.expectedReturn && !expectedReturnAt) return { error: "La fecha esperada de regreso no es válida" };
  if (expectedReturnAt && new Date(expectedReturnAt).getTime() <= Date.now()) return { error: "La fecha esperada de regreso debe ser posterior a ahora" };

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id, status, location")
    .eq("id", form.vehicleId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };

  // Si el vehículo ya está en taller por otra orden, se conserva el estado que esa orden guardó.
  const { data: openOrders } = await supabase
    .from("repair_orders")
    .select("vehicle_status_before")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicle.id)
    .in("status", [...OPEN_REPAIR_STATUSES]);
  const openBefore = (openOrders ?? []).map((order) => order.vehicle_status_before).find((status) => status && status !== "in_repair");

  const { count } = await supabase.from("repair_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
  const roNo = `RO-${String((count ?? 0) + 1).padStart(5, "0")}`;
  const { data, error } = await supabase
    .from("repair_orders")
    .insert({
      dealer_id: dealerId,
      vehicle_id: vehicle.id,
      ro_no: roNo,
      status: "received",
      diagnosis: form.description,
      vehicle_status_before: vehicleStatusBeforeRepair(vehicle.status, openBefore)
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
      .eq("id", vehicle.id)
      .eq("dealer_id", dealerId);
  }
  await logAudit({ action: "create", entity: "repair_order", entityId: data?.id, dealerId });

  // El conduce de salida no bloquea la orden: si no se puede registrar, la orden queda abierta y se avisa.
  let message = "Orden de reparación abierta";
  let warning: string | undefined;
  if (workshop && repairOrderNeedsConduce(workshop.kind, form.registerConduce)) {
    const conduce = await registerWorkshopConduce({ dealerId, vehicle, workshop, roNo, expectedReturnAt });
    if (conduce.conduceNo) {
      message = `Orden ${roNo} abierta y conduce ${conduce.conduceNo} registrado hacia ${workshop.name}`;
      await logAudit({ action: "create", entity: "vehicle_exit", meta: { vehicle_id: vehicle.id, reason: "workshop", conduce_no: conduce.conduceNo, workshop_id: workshop.id, repair_order: roNo }, dealerId });
    } else {
      warning = `La orden se abrió, pero no se registró el conduce de salida: ${conduce.reason} Regístralo en Conduces.`;
    }
  }
  revalidatePath("/workshop");
  revalidateVehicle(vehicle.id);
  revalidatePath("/conduces");
  return { success: message, ...(warning ? { warning } : {}) };
});

export const addRepairItemAction = withPermission("workshop.items", async (formData: FormData, dealerId: string) => {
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
  const { data: order } = await supabase
    .from("repair_orders")
    .select("vehicle_id")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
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
  if (order?.vehicle_id) revalidateVehicle(order.vehicle_id);
  else revalidatePath("/inventory");
  return { success: "Partida agregada" };
});

export const assignMechanicAction = withPermission("workshop.assign_mechanic", async (formData: FormData, dealerId: string) => {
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

export const setRepairStatusAction = withPermission("workshop.status", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  const status = String(formData.get("status") ?? "") as "received" | "in_progress" | "ready" | "delivered" | "cancelled";
  if (!orderId) return { error: "Orden requerida" };

  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("repair_orders")
    .select("vehicle_id, vehicle_status_before")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const { error } = await supabase.from("repair_orders").update({ status }).eq("id", orderId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await syncRepairOrderCost(createSupabaseAdminClient(), dealerId, orderId);
  await logAudit({ action: "status_change", entity: "repair_order", entityId: orderId, dealerId });

  let warning: string | undefined;
  if (order && isClosingRepairStatus(status)) {
    // Al cerrar la última orden abierta el vehículo deja de estar «En taller» (hasta ahora nada lo devolvía).
    const admin = createSupabaseAdminClient();
    const [{ data: vehicle }, { count: otherOpenOrders }] = await Promise.all([
      admin.from("vehicles").select("status").eq("id", order.vehicle_id).eq("dealer_id", dealerId).maybeSingle(),
      admin
        .from("repair_orders")
        .select("id", { count: "exact", head: true })
        .eq("dealer_id", dealerId)
        .eq("vehicle_id", order.vehicle_id)
        .neq("id", orderId)
        .in("status", [...OPEN_REPAIR_STATUSES])
    ]);
    if (shouldRestoreVehicleStatus({ newOrderStatus: status, vehicleStatus: vehicle?.status ?? null, otherOpenOrders: otherOpenOrders ?? 0 })) {
      const restored = restoredVehicleStatus(order.vehicle_status_before);
      await admin.from("vehicles").update({ status: restored as VehicleStatus }).eq("id", order.vehicle_id).eq("dealer_id", dealerId);
      await logAudit({ action: "update", entity: "vehicle", entityId: order.vehicle_id, meta: { status: restored, from: "in_repair", reason: "repair_order_closed" }, dealerId });
    }
    // Si el vehículo sigue con el conduce de taller abierto, se avisa para que se registre su regreso.
    const { data: openExit } = await admin
      .from("vehicle_exits")
      .select("conduce_no")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", order.vehicle_id)
      .in("reason", ["workshop", "paint"])
      .is("returned_at", null)
      .is("voided_at", null)
      .limit(1)
      .maybeSingle();
    if (openExit && status === "delivered") {
      warning = `El vehículo sigue con el conduce ${openExit.conduce_no} abierto. Registra su regreso.`;
    }
  }
  revalidatePath("/workshop");
  if (order?.vehicle_id) revalidateVehicle(order.vehicle_id);
  else revalidatePath("/inventory");
  return { success: "Estado actualizado", ...(warning ? { warning } : {}) };
});

/** Registra el regreso de un conduce de taller o pintura desde el módulo Taller (quien trabaja aquí no edita inventario). */
export const returnWorkshopExitAction = withPermission("workshop.status", async (formData: FormData, dealerId: string) => {
  const parsed = parseExitReturnForm(formData);
  if (!parsed.ok) return { error: parsed.error };
  const closeError = await closeVehicleExit(createSupabaseAdminClient(), dealerId, parsed.value, { onlyReasons: ["workshop", "paint"] });
  if (closeError) return { error: closeError };
  await logAudit({ action: "update", entity: "vehicle_exit", entityId: parsed.value.exitId, meta: { returned: true, vehicle_id: parsed.value.vehicleId, odometer_in: parsed.value.odometerIn, source: "workshop" }, dealerId });
  revalidatePath("/workshop");
  revalidatePath("/conduces");
  revalidateVehicle(parsed.value.vehicleId);
  return { success: "Vehículo devuelto" };
});

/** Pasa un vehículo de un taller a otro: cierra el conduce abierto y abre uno nuevo, en una sola transacción. */
export const transferWorkshopAction = withPermission("workshop.status", async (formData: FormData, dealerId: string) => {
  const parsed = parseTransferForm(Object.fromEntries(formData));
  if (!parsed.ok) return { error: parsed.error };
  const { exitId, workshopId, receivedBy, notes } = parsed.value;

  const admin = createSupabaseAdminClient();
  const { data: exit } = await admin
    .from("vehicle_exits")
    .select("vehicle_id")
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const { data, error } = await admin.rpc("transfer_vehicle_between_workshops", {
    p_dealer_id: dealerId,
    p_exit_id: exitId,
    p_workshop_id: workshopId,
    p_received_by: receivedBy,
    p_notes: notes
  });
  if (error) return { error: error.message };
  const created = data?.[0];
  await logAudit({ action: "update", entity: "vehicle_exit", entityId: exitId, meta: { transferred_to_workshop: workshopId, new_conduce_no: created?.new_conduce_no ?? null }, dealerId });
  revalidatePath("/workshop");
  revalidatePath("/conduces");
  if (exit?.vehicle_id) revalidateVehicle(exit.vehicle_id);
  return { success: created ? `Vehículo trasladado. Conduce ${created.new_conduce_no} registrado` : "Vehículo trasladado" };
});

// ----------------------------- catálogo de talleres -----------------------------
// Solo quien administra el taller (owner, admin, manager y service) edita el catálogo; coincide con la política RLS de `workshops`.
const CATALOG_OPTIONS = { roles: [...WORKSHOP_CATALOG_ROLES] };

function workshopDbError(error: { code?: string; message: string }): string {
  if (error.code === "23505") return "Ya existe un taller con ese nombre.";
  if (error.code === "23503") return "La sucursal indicada no existe.";
  return error.message;
}

export const createWorkshopAction = withPermission("workshop.manage_workshops", async (formData: FormData, dealerId: string, userId: string) => {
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

export const updateWorkshopAction = withPermission("workshop.manage_workshops", async (formData: FormData, dealerId: string) => {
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

export const setWorkshopActiveAction = withPermission("workshop.manage_workshops", async (formData: FormData, dealerId: string) => {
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
