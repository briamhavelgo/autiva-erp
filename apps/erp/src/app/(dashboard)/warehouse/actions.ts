"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { getPermissions } from "@/lib/user-permissions";
import {
  normalizeVin, partDetailsSchema, partEntrySchema, partExitError, partExitSchema, partSchema, partVinSchema,
  vinDiffers, warehouseErrorMessage, warehouseSchema
} from "@/lib/warehouse-parts";
import type { ActionResult } from "@/lib/use-toast-action";

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Datos inválidos";
}

// ---------------------------------------------------------------------------------------------
// Almacenes: solo owner, admin o gerente (lo impone RLS).
// ---------------------------------------------------------------------------------------------
export const createWarehouseAction = withPermission("warehouse.manage_warehouses", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = warehouseSchema.safeParse({ name: formText(formData, "name"), location: formText(formData, "location") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("warehouses")
    .insert({ dealer_id: dealerId, ...parsed.data })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: warehouseErrorMessage(error, "No se pudo crear el almacén") };

  await logAudit({ action: "create", entity: "warehouse", entityId: data.id, meta: { name: parsed.data.name }, dealerId });
  revalidatePath("/warehouse");
  return { success: "Almacén creado" };
});

export const updateWarehouseAction = withPermission("warehouse.manage_warehouses", async (formData, dealerId): Promise<ActionResult> => {
  const warehouseId = formText(formData, "warehouse_id");
  if (!z.uuid().safeParse(warehouseId).success) return { error: "Almacén inválido" };
  const parsed = warehouseSchema.safeParse({ name: formText(formData, "name"), location: formText(formData, "location") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const isActive = formText(formData, "is_active") !== "false";

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("warehouses")
    .update({ ...parsed.data, is_active: isActive })
    .eq("id", warehouseId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: warehouseErrorMessage(error, "No se pudo actualizar el almacén") };
  if (!data) return { error: "No tienes permiso para editar almacenes o el almacén no existe" };

  await logAudit({ action: "update", entity: "warehouse", entityId: warehouseId, meta: { name: parsed.data.name, is_active: isActive }, dealerId });
  revalidatePath("/warehouse");
  return { success: "Almacén actualizado" };
});

// ---------------------------------------------------------------------------------------------
// Piezas y movimientos: la base valida todo dentro del RPC antes de tocar la existencia.
// ---------------------------------------------------------------------------------------------
export const registerPartAction = withPermission("warehouse.create", async (formData, dealerId): Promise<ActionResult> => {
  const kind = formText(formData, "kind");
  const parsed = partSchema.safeParse({
    warehouse_id: formText(formData, "warehouse_id"),
    kind,
    name: formText(formData, "name"),
    part_number: formText(formData, "part_number"),
    assigned_vin: formText(formData, "assigned_vin"),
    // Una pieza individual siempre es una unidad; el formulario no pide la cantidad.
    quantity: kind === "individual" ? 1 : formText(formData, "quantity"),
    notes: formText(formData, "notes")
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data: partId, error } = await supabase.rpc("register_warehouse_part", {
    p_warehouse_id: parsed.data.warehouse_id,
    p_kind: parsed.data.kind,
    p_name: parsed.data.name,
    p_part_number: parsed.data.part_number ?? "",
    p_assigned_vin: parsed.data.assigned_vin ?? "",
    p_quantity: parsed.data.quantity,
    p_notes: parsed.data.notes ?? undefined
  });
  if (error || !partId) return { error: warehouseErrorMessage(error, "No se pudo registrar la pieza") };

  await logAudit({
    action: "create", entity: "warehouse_part", entityId: partId,
    meta: {
      warehouse_id: parsed.data.warehouse_id, kind: parsed.data.kind, quantity: parsed.data.quantity,
      assigned_vin: parsed.data.assigned_vin
    },
    dealerId
  });
  revalidatePath("/warehouse");
  return { success: "Pieza registrada con su entrada" };
});

export const updatePartDetailsAction = withPermission("warehouse.edit", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = partDetailsSchema.safeParse({
    part_id: formText(formData, "part_id"),
    name: formText(formData, "name"),
    part_number: formText(formData, "part_number"),
    notes: formText(formData, "notes")
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("warehouse_parts")
    .update({ name: parsed.data.name, part_number: parsed.data.part_number, notes: parsed.data.notes })
    .eq("id", parsed.data.part_id)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) return { error: warehouseErrorMessage(error, "No se pudo actualizar la pieza") };
  if (!data) return { error: "No se encontró la pieza" };

  await logAudit({ action: "update", entity: "warehouse_part", entityId: parsed.data.part_id, meta: { name: parsed.data.name }, dealerId });
  revalidatePath("/warehouse");
  return { success: "Pieza actualizada" };
});

export const registerPartEntryAction = withPermission("warehouse.entry", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = partEntrySchema.safeParse({
    part_id: formText(formData, "part_id"),
    quantity: formText(formData, "quantity") || "1",
    notes: formText(formData, "notes")
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data: movementId, error } = await supabase.rpc("register_warehouse_part_entry", {
    p_part_id: parsed.data.part_id,
    p_quantity: parsed.data.quantity,
    p_notes: parsed.data.notes ?? undefined
  });
  if (error || !movementId) return { error: warehouseErrorMessage(error, "No se pudo registrar la entrada") };

  await logAudit({
    action: "create", entity: "warehouse_part_movement", entityId: movementId,
    meta: { part_id: parsed.data.part_id, movement_type: "entry", quantity: parsed.data.quantity }, dealerId
  });
  revalidatePath("/warehouse");
  return { success: "Entrada registrada" };
});

export const registerPartExitAction = withPermission("warehouse.exit", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = partExitSchema.safeParse({
    part_id: formText(formData, "part_id"),
    quantity: formText(formData, "quantity") || "1",
    destination_vin: formText(formData, "destination_vin"),
    reason: formText(formData, "reason"),
    notes: formText(formData, "notes")
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  // Aviso temprano con el mismo criterio de la base; el RPC vuelve a validar con la pieza bloqueada.
  const { data: part, error: partError } = await supabase
    .from("warehouse_parts")
    .select("kind, assigned_vin, quantity_on_hand")
    .eq("id", parsed.data.part_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (partError) return { error: "No se pudo consultar la pieza" };
  if (!part) return { error: "La pieza no existe" };
  const exitError = partExitError(part, parsed.data);
  if (exitError) return { error: exitError };

  const { data: movementId, error } = await supabase.rpc("register_warehouse_part_exit", {
    p_part_id: parsed.data.part_id,
    p_quantity: parsed.data.quantity,
    p_destination_vin: parsed.data.destination_vin ?? "",
    p_reason: parsed.data.reason ?? undefined,
    p_notes: parsed.data.notes ?? undefined
  });
  if (error || !movementId) return { error: warehouseErrorMessage(error, "No se pudo registrar la salida") };

  await logAudit({
    action: "create", entity: "warehouse_part_movement", entityId: movementId,
    meta: {
      part_id: parsed.data.part_id, movement_type: "exit", quantity: parsed.data.quantity,
      original_vin: part.assigned_vin, destination_vin: parsed.data.destination_vin,
      vin_differs: vinDiffers(part.assigned_vin, parsed.data.destination_vin), reason: parsed.data.reason
    },
    dealerId
  });
  revalidatePath("/warehouse");
  return { success: "Salida registrada" };
});

/** Asignar un chasis a una pieza sin asignar lo hace quien escribe en Almacén; cambiar uno ya asignado exige `warehouse.reassign_vin`. */
export const reassignPartVinAction = withPermission("warehouse.assign_vin", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = partVinSchema.safeParse({
    part_id: formText(formData, "part_id"),
    vin: formText(formData, "vin"),
    reason: formText(formData, "reason")
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase.from("warehouse_parts").select("assigned_vin").eq("id", parsed.data.part_id).eq("dealer_id", dealerId).maybeSingle();
  if (current?.assigned_vin && !(await getPermissions()).has("warehouse.reassign_vin")) {
    return { error: "No tienes permiso para cambiar el chasis de una pieza ya asignada." };
  }
  const { data: movementId, error } = await supabase.rpc("reassign_warehouse_part_vin", {
    p_part_id: parsed.data.part_id,
    p_vin: parsed.data.vin ?? "",
    p_reason: parsed.data.reason ?? undefined
  });
  if (error || !movementId) return { error: warehouseErrorMessage(error, "No se pudo cambiar el chasis") };

  await logAudit({
    action: "update", entity: "warehouse_part", entityId: parsed.data.part_id,
    meta: { event: "vin_reassigned", vin: normalizeVin(parsed.data.vin), reason: parsed.data.reason }, dealerId
  });
  revalidatePath("/warehouse");
  return { success: parsed.data.vin ? "Chasis asignado" : "La pieza quedó sin chasis asignado" };
});
