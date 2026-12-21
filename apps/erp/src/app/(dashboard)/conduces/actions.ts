"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";
import { claimAttachmentPath, validateClaimAttachment } from "@/lib/claim-attachments";
import { vehicleExitBlockReason } from "@/lib/vehicle-exits";

const CONDUCE_BUCKET = "conduce-signed";

async function removeObject(path: string) {
  try {
    await createSupabaseAdminClient().storage.from(CONDUCE_BUCKET).remove([path]);
  } catch {
    // La limpieza no debe ocultar el resultado de la acción principal.
  }
}

/**
 * Adjunta (o reemplaza) el conduce firmado: PDF o foto, hasta 10 MB. Se valida el tipo, el tamaño
 * y la firma real del archivo. Un conduce anulado no admite evidencia.
 */
export const uploadSignedConduceAction = withPermission("inventory.exits", async (formData: FormData, dealerId: string, userId: string) => {
  const exitId = String(formData.get("exit_id") ?? "");
  if (!z.uuid().safeParse(exitId).success) return { error: "Conduce inválido" };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Elige el archivo del conduce firmado" };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const invalid = validateClaimAttachment({ name: file.name, type: file.type, size: file.size, bytes });
  if (invalid) return { error: invalid };

  const supabase = await createSupabaseServerClient();
  const { data: exit } = await supabase
    .from("vehicle_exits")
    .select("id, vehicle_id, voided_at, signed_file_path")
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!exit) return { error: "Conduce no encontrado" };
  if (exit.voided_at) return { error: "El conduce está anulado y no admite archivos." };

  const path = claimAttachmentPath(dealerId, exitId, randomUUID(), file.name);
  const { error: uploadError } = await supabase.storage.from(CONDUCE_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false });
  if (uploadError) return { error: "No se pudo guardar el archivo. Intenta de nuevo." };

  const { data: updated, error } = await supabase
    .from("vehicle_exits")
    .update({ signed_file_path: path, signed_file_name: file.name.slice(0, 255), signed_at: new Date().toISOString(), signed_by: userId })
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .is("voided_at", null)
    .select("id")
    .maybeSingle();
  if (error || !updated) {
    await removeObject(path);
    return { error: error?.message ?? "El conduce ya no admite archivos." };
  }

  if (exit.signed_file_path) await removeObject(exit.signed_file_path);
  await logAudit({
    action: "update",
    entity: "vehicle_exit",
    entityId: exitId,
    meta: { signed: true, replaced: Boolean(exit.signed_file_path), vehicle_id: exit.vehicle_id },
    dealerId
  });
  revalidatePath("/conduces");
  revalidatePath(`/conduces/${exitId}`);
  revalidateVehicle(exit.vehicle_id);
  return { success: exit.signed_file_path ? "Conduce firmado reemplazado" : "Conduce firmado adjuntado" };
});

/**
 * Crea el conduce de entrega de una venta facturada, con la venta, el cliente y el vehículo ya enlazados.
 * Hay uno vigente por venta; se cierra solo cuando el administrador autoriza la entrega.
 */
export const createSaleDeliveryConduceAction = withPermission("sales.delivery", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!z.uuid().safeParse(orderId).success) return { error: "Orden no encontrada" };

  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("sale_orders")
    .select("id, order_no, status, vehicle_id, customers!sale_orders_same_dealer_customer_fkey(full_name, phone), vehicles!sale_orders_same_dealer_vehicle_fkey(id, status, mileage)")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) return { error: "Orden no encontrada" };
  if (order.status !== "invoiced") return { error: "El conduce de entrega se crea sobre una venta facturada y pendiente de entregar." };
  const vehicle = order.vehicles;
  if (!vehicle) return { error: "La venta no tiene un vehículo." };

  const { data: existing, error: existingError } = await supabase
    .from("vehicle_exits")
    .select("conduce_no")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId)
    .is("voided_at", null)
    .maybeSingle();
  if (existingError) return { error: "No se pudo verificar si la venta ya tiene un conduce de entrega." };
  if (existing) return { error: `Esta venta ya tiene el conduce de entrega ${existing.conduce_no}.` };

  const { data: openExit, error: openError } = await supabase
    .from("vehicle_exits")
    .select("out_at")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicle.id)
    .is("returned_at", null)
    .is("voided_at", null)
    .limit(1)
    .maybeSingle();
  if (openError) return { error: "No se pudo verificar si el vehículo ya tiene una salida abierta." };
  const blocked = vehicleExitBlockReason({ status: vehicle.status, reason: "delivery", hasInvoicedSale: true, openExitOutAt: openExit?.out_at ?? null });
  if (blocked) return { error: blocked };

  const { data: created, error } = await supabase
    .from("vehicle_exits")
    .insert({
      dealer_id: dealerId,
      vehicle_id: vehicle.id,
      reason: "delivery",
      sale_order_id: orderId,
      customer_name: order.customers?.full_name ?? null,
      customer_phone: order.customers?.phone ?? null,
      odometer_out: vehicle.mileage > 0 ? vehicle.mileage : null,
      notes: `Entrega de la venta ${order.order_no}`
    })
    .select("id, conduce_no")
    .single();
  if (error) return { error: error.message };
  await logAudit({
    action: "create",
    entity: "vehicle_exit",
    entityId: created.id,
    meta: { vehicle_id: vehicle.id, reason: "delivery", conduce_no: created.conduce_no, sale_order_id: orderId },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/conduces");
  revalidateVehicle(vehicle.id);
  return { success: `Conduce ${created.conduce_no} creado` };
});
