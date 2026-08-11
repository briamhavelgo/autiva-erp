"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, type Currency, type VehicleStatus } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

export interface ActionResult {
  error?: string;
  success?: string;
}

const vehicleSchema = z.object({
  stock_no: z.string().min(1, "Stock requerido"),
  vin: z.string().min(5, "VIN inválido").max(17),
  make: z.string().min(1, "Marca requerida"),
  model: z.string().min(1, "Modelo requerido"),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  color: z.string().optional(),
  mileage: z.coerce.number().int().min(0).default(0),
  engine: z.string().optional(),
  transmission: z.string().optional(),
  status: z.enum(["in_transit", "in_stock", "available", "reserved", "sold", "in_repair", "consigned", "in_auction", "lost"]).default("available"),
  source: z.string().default("purchase"),
  lot_number: z.string().optional(),
  purchase_price: z.coerce.number().min(0).optional(),
  purchase_currency: z.enum(["DOP", "USD"]).default("USD"),
  cif_usd: z.coerce.number().min(0).optional(),
  co2_g_km: z.coerce.number().int().min(0).optional(),
  list_price: z.coerce.number().min(0).optional(),
  list_currency: z.enum(["DOP", "USD"]).default("DOP"),
  acquired_at: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional()
});

function toNullable<T>(v: T | undefined): T | null {
  return v === undefined || v === "" ? null : v;
}

export const createVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("vehicles")
    .insert({
      dealer_id: dealerId,
      stock_no: d.stock_no,
      vin: d.vin.toUpperCase(),
      make: d.make,
      model: d.model,
      year: d.year ?? null,
      color: toNullable(d.color),
      mileage: d.mileage,
      engine: toNullable(d.engine),
      transmission: toNullable(d.transmission),
      status: d.status,
      source: d.source,
      lot_number: toNullable(d.lot_number),
      purchase_price: d.purchase_price ?? null,
      purchase_currency: d.purchase_currency as Currency,
      cif_usd: d.cif_usd ?? null,
      co2_g_km: d.co2_g_km ?? null,
      list_price: d.list_price ?? null,
      list_currency: d.list_currency as Currency,
      acquired_at: toNullable(d.acquired_at),
      location: toNullable(d.location),
      description: toNullable(d.description)
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "vehicle", entityId: data.id, dealerId });
  revalidatePath("/inventory");
  redirect(`/inventory/${data.id}`);
});

export const updateVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };
  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("vehicles").update({
    stock_no: d.stock_no, vin: d.vin.toUpperCase(), make: d.make, model: d.model,
    year: d.year ?? null, color: toNullable(d.color), mileage: d.mileage,
    engine: toNullable(d.engine), transmission: toNullable(d.transmission), status: d.status,
    source: d.source, lot_number: toNullable(d.lot_number), purchase_price: d.purchase_price ?? null,
    purchase_currency: d.purchase_currency as Currency, cif_usd: d.cif_usd ?? null,
    co2_g_km: d.co2_g_km ?? null, list_price: d.list_price ?? null,
    list_currency: d.list_currency as Currency, acquired_at: toNullable(d.acquired_at),
    location: toNullable(d.location), description: toNullable(d.description)
  }).eq("id", vehicleId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
  return { success: "Vehículo actualizado" };
});

export const deleteVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };
  const supabase = await createSupabaseServerClient();
  const checks = await Promise.all([
    supabase.from("sale_orders").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
    supabase.from("repair_orders").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
    supabase.from("vehicle_costs").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
    supabase.from("vehicle_exits").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
    supabase.from("consignments").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
    supabase.from("auctions").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId)
  ]);
  if (checks.some((result) => result.error)) return { error: "No se pudo validar las referencias del vehículo" };
  if (checks.some((result) => (result.count ?? 0) > 0)) return { error: "No se puede eliminar: el vehículo tiene operaciones o movimientos asociados" };

  const { error } = await supabase.from("vehicles").delete().eq("id", vehicleId).eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "delete", entity: "vehicle", entityId: vehicleId, dealerId });
  revalidatePath("/inventory");
  redirect("/inventory");
});

const costSchema = z.object({
  vehicle_id: z.string().min(1),
  type: z.string().min(1, "Tipo requerido"),
  amount: z.coerce.number().min(0.01, "Monto inválido"),
  currency: z.enum(["DOP", "USD"]).default("DOP"),
  date: z.string().optional(),
  note: z.string().optional()
});

export const addVehicleCostAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = costSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("vehicle_costs").insert({
    dealer_id: dealerId,
    vehicle_id: parsed.data.vehicle_id,
    type: parsed.data.type,
    amount: parsed.data.amount,
    currency: parsed.data.currency as Currency,
    date: parsed.data.date || new Date().toISOString().slice(0, 10),
    note: toNullable(parsed.data.note)
  });
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "vehicle_cost", entityId: parsed.data.vehicle_id, dealerId });
  revalidatePath(`/inventory/${parsed.data.vehicle_id}`);
  return { success: "Costo registrado" };
});

const exitSchema = z.object({
  vehicle_id: z.string().min(1),
  reason: z.string().default("test_drive"),
  customer_name: z.string().optional(),
  customer_phone: z.string().optional(),
  driver_name: z.string().optional(),
  notes: z.string().optional()
});

export const createExitAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = exitSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("vehicle_exits").insert({
    dealer_id: dealerId,
    vehicle_id: parsed.data.vehicle_id,
    reason: parsed.data.reason,
    customer_name: toNullable(parsed.data.customer_name),
    customer_phone: toNullable(parsed.data.customer_phone),
    driver_name: toNullable(parsed.data.driver_name),
    notes: toNullable(parsed.data.notes)
  });
  if (error) return { error: error.message };
  revalidatePath(`/inventory/${parsed.data.vehicle_id}`);
  return { success: "Conduce registrado" };
});

export const returnExitAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const exitId = String(formData.get("exit_id"));
  const vehicleId = String(formData.get("vehicle_id"));
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("vehicle_exits")
    .update({ returned_at: new Date().toISOString() })
    .eq("id", exitId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  revalidatePath(`/inventory/${vehicleId}`);
  return { success: "Vehículo devuelto" };
});

export const updateVehicleStatusAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id"));
  const status = String(formData.get("status")) as VehicleStatus;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("vehicles")
    .update({ status })
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, meta: { status }, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  return { success: `Estado actualizado a ${status}` };
});
