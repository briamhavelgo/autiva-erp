"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, type Currency, type VehicleStatus } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { calcularImpuestosVehiculo } from "@/lib/dgii-tax";
import { syncVehicleBaseCosts } from "@/lib/vehicle-costs-sync";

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
  cif_exchange_rate: z.coerce.number().min(0).optional(),
  co2_g_km: z.coerce.number().int().min(0).optional(),
  placa_amount: z.coerce.number().min(0).optional(),
  marbete_amount: z.coerce.number().min(0).optional(),
  co2_amount: z.coerce.number().min(0).optional(),
  list_price: z.coerce.number().min(0).optional(),
  list_currency: z.enum(["DOP", "USD"]).default("DOP"),
  acquired_at: z.string().optional(),
  location: z.string().optional(),
  description: z.string().optional()
});

function toNullable<T>(v: T | undefined): T | null {
  return v === undefined || v === "" ? null : v;
}

async function uploadVehiclePhotos(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  stockNo: string,
  files: File[],
  existingPhotos: string[] = []
): Promise<{ photos: string[]; error?: string }> {
  const validFiles = files.filter((f) => f && f.size > 0);
  if (existingPhotos.length + validFiles.length > 5) {
    return { photos: existingPhotos, error: "Excede el límite máximo de 5 fotos por vehículo." };
  }

  const uploadedUrls: string[] = [...existingPhotos];

  for (let i = 0; i < validFiles.length; i++) {
    const file = validFiles[i]!;
    const cleanFileName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
    const storagePath = `${dealerId}/vehicles/${stockNo}/${Date.now()}-${i}-${cleanFileName}`;

    const { error: uploadError } = await supabase.storage
      .from("vehicle-photos")
      .upload(storagePath, file, { contentType: file.type, upsert: true });

    if (uploadError) {
      return { photos: uploadedUrls, error: `Error al subir foto: ${uploadError.message}` };
    }

    const { data: publicUrlData } = supabase.storage.from("vehicle-photos").getPublicUrl(storagePath);
    uploadedUrls.push(publicUrlData.publicUrl);
  }

  return { photos: uploadedUrls };
}

export const createVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const uploadResult = await uploadVehiclePhotos(supabase, dealerId, d.stock_no, photoFiles, []);
  if (uploadResult.error) return { error: uploadResult.error };

  const impuestos = calcularImpuestosVehiculo({
    cifUsd: d.cif_usd,
    tasaCambio: d.cif_exchange_rate,
    co2GPerKm: d.co2_g_km,
    anioFabricacion: d.year,
    precioLista: d.list_price,
    monedaLista: d.list_currency as "DOP" | "USD"
  });

  const placaAmount = d.placa_amount !== undefined && !isNaN(d.placa_amount) ? d.placa_amount : impuestos.placa;
  const marbeteAmount = d.marbete_amount !== undefined && !isNaN(d.marbete_amount) ? d.marbete_amount : impuestos.marbete;
  const co2Amount = d.co2_amount !== undefined && !isNaN(d.co2_amount) ? d.co2_amount : impuestos.co2;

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
      cif_exchange_rate: d.cif_exchange_rate ?? null,
      co2_g_km: d.co2_g_km ?? null,
      placa_amount: placaAmount,
      marbete_amount: marbeteAmount,
      co2_amount: co2Amount,
      list_price: d.list_price ?? null,
      list_currency: d.list_currency as Currency,
      acquired_at: toNullable(d.acquired_at),
      location: toNullable(d.location),
      description: toNullable(d.description),
      photos: uploadResult.photos
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  await syncVehicleBaseCosts(supabase, dealerId, data.id, {
    purchasePrice: d.purchase_price,
    purchaseCurrency: d.purchase_currency,
    placaAmount,
    marbeteAmount,
    co2Amount,
    date: d.acquired_at
  });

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

  const { data: existing } = await supabase
    .from("vehicles")
    .select("photos")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .single();

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const uploadResult = await uploadVehiclePhotos(supabase, dealerId, d.stock_no, photoFiles, existing?.photos ?? []);
  if (uploadResult.error) return { error: uploadResult.error };

  const impuestos = calcularImpuestosVehiculo({
    cifUsd: d.cif_usd,
    tasaCambio: d.cif_exchange_rate,
    co2GPerKm: d.co2_g_km,
    anioFabricacion: d.year,
    precioLista: d.list_price,
    monedaLista: d.list_currency as "DOP" | "USD"
  });

  const placaAmount = d.placa_amount !== undefined && !isNaN(d.placa_amount) ? d.placa_amount : impuestos.placa;
  const marbeteAmount = d.marbete_amount !== undefined && !isNaN(d.marbete_amount) ? d.marbete_amount : impuestos.marbete;
  const co2Amount = d.co2_amount !== undefined && !isNaN(d.co2_amount) ? d.co2_amount : impuestos.co2;

  const { error } = await supabase.from("vehicles").update({
    stock_no: d.stock_no, vin: d.vin.toUpperCase(), make: d.make, model: d.model,
    year: d.year ?? null, color: toNullable(d.color), mileage: d.mileage,
    engine: toNullable(d.engine), transmission: toNullable(d.transmission), status: d.status,
    source: d.source, lot_number: toNullable(d.lot_number), purchase_price: d.purchase_price ?? null,
    purchase_currency: d.purchase_currency as Currency,
    cif_usd: d.cif_usd ?? null, cif_exchange_rate: d.cif_exchange_rate ?? null,
    co2_g_km: d.co2_g_km ?? null,
    placa_amount: placaAmount, marbete_amount: marbeteAmount, co2_amount: co2Amount,
    list_price: d.list_price ?? null, list_currency: d.list_currency as Currency,
    acquired_at: toNullable(d.acquired_at), location: toNullable(d.location),
    description: toNullable(d.description), photos: uploadResult.photos
  }).eq("id", vehicleId).eq("dealer_id", dealerId);

  if (error) return { error: error.message };

  await syncVehicleBaseCosts(supabase, dealerId, vehicleId, {
    purchasePrice: d.purchase_price,
    purchaseCurrency: d.purchase_currency,
    placaAmount,
    marbeteAmount,
    co2Amount,
    date: d.acquired_at
  });

  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
  return { success: "Vehículo actualizado" };
});

export const uploadVehiclePhotosAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };

  const supabase = await createSupabaseServerClient();
  const { data: vehicle, error: fetchError } = await supabase
    .from("vehicles")
    .select("stock_no, photos")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .single();

  if (fetchError || !vehicle) return { error: "Vehículo no encontrado" };

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (photoFiles.length === 0) return { error: "No se seleccionó ninguna foto" };

  const uploadResult = await uploadVehiclePhotos(supabase, dealerId, vehicle.stock_no, photoFiles, vehicle.photos ?? []);
  if (uploadResult.error) return { error: uploadResult.error };

  const { error: updateError } = await supabase
    .from("vehicles")
    .update({ photos: uploadResult.photos })
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId);

  if (updateError) return { error: updateError.message };

  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, meta: { photoCount: uploadResult.photos.length }, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
  return { success: "Fotos agregadas" };
});

export const deleteVehiclePhotoAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const photoUrl = String(formData.get("photo_url") ?? "");
  if (!vehicleId || !photoUrl) return { error: "Datos requeridos" };

  const supabase = await createSupabaseServerClient();
  const { data: vehicle, error: fetchError } = await supabase
    .from("vehicles")
    .select("photos")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .single();

  if (fetchError || !vehicle) return { error: "Vehículo no encontrado" };

  const updatedPhotos = (vehicle.photos ?? []).filter((p) => p !== photoUrl);

  const match = photoUrl.match(/\/vehicle-photos\/(.+)$/);
  if (match?.[1]) {
    await supabase.storage.from("vehicle-photos").remove([decodeURIComponent(match[1])]);
  }

  const { error: updateError } = await supabase
    .from("vehicles")
    .update({ photos: updatedPhotos })
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId);

  if (updateError) return { error: updateError.message };

  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, meta: { deletedPhoto: photoUrl }, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
  return { success: "Foto eliminada" };
});

export const deleteVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };
  const supabase = await createSupabaseServerClient();

  const { data: v } = await supabase.from("vehicles").select("photos").eq("id", vehicleId).eq("dealer_id", dealerId).single();
  if (v?.photos && v.photos.length > 0) {
    for (const url of v.photos) {
      const match = url.match(/\/vehicle-photos\/(.+)$/);
      if (match?.[1]) {
        await supabase.storage.from("vehicle-photos").remove([decodeURIComponent(match[1])]);
      }
    }
  }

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
    source_type: "manual",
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

export const deleteVehicleCostAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const costId = String(formData.get("cost_id") ?? "");
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!costId || !vehicleId) return { error: "ID de costo y vehículo requeridos" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("vehicle_costs")
    .delete()
    .eq("id", costId)
    .eq("dealer_id", dealerId);

  if (error) return { error: error.message };
  await logAudit({ action: "delete", entity: "vehicle_cost", entityId: costId, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  return { success: "Costo eliminado" };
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

export const importVehiclesAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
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

  // Get existing vehicles for this dealer to check duplicates
  const { data: existingVehicles } = await supabase
    .from("vehicles")
    .select("id, vin, stock_no")
    .eq("dealer_id", dealerId);

  const existingByVin = new Map<string, { id: string; stock_no: string }>();
  const existingStockNos = new Set<string>();

  (existingVehicles ?? []).forEach((v) => {
    existingByVin.set(v.vin.toUpperCase(), { id: v.id, stock_no: v.stock_no });
    existingStockNos.add(v.stock_no);
  });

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

  let created = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;
  const errors: Array<{ row: number; message: string }> = [];

  let nextStockIndex = existingStockNos.size + 1;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 1;
    const vin = String(row.vin || "").trim().toUpperCase();

    if (!vin || !row.make || !row.model) {
      failed++;
      errors.push({ row: rowNumber, message: "Campos requeridos incompletos (VIN, Marca o Modelo)." });
      continue;
    }

    const existing = existingByVin.get(vin);

    if (existing) {
      if (options.upsertDuplicates) {
        const rowImpuestos = calcularImpuestosVehiculo({
          cifUsd: row.cif_usd,
          tasaCambio: row.cif_exchange_rate,
          co2GPerKm: row.co2_g_km,
          anioFabricacion: row.year,
          precioLista: row.list_price,
          monedaLista: (row.list_currency || "DOP") as "DOP" | "USD"
        });

        const updatePayload: Record<string, any> = {
          make: row.make,
          model: row.model,
          year: row.year ?? null,
          color: toNullable(row.color),
          mileage: row.mileage ?? 0,
          engine: toNullable(row.engine),
          transmission: toNullable(row.transmission),
          status: row.status || "available",
          source: row.source || "purchase",
          lot_number: toNullable(row.lot_number),
          purchase_price: row.purchase_price ?? null,
          purchase_currency: row.purchase_currency || "USD",
          cif_usd: row.cif_usd ?? null,
          cif_exchange_rate: row.cif_exchange_rate ?? null,
          co2_g_km: row.co2_g_km ?? null,
          placa_amount: row.placa_amount ?? rowImpuestos.placa,
          marbete_amount: row.marbete_amount ?? rowImpuestos.marbete,
          co2_amount: row.co2_amount ?? rowImpuestos.co2,
          list_price: row.list_price ?? null,
          list_currency: row.list_currency || "DOP",
          location: toNullable(row.location),
          description: toNullable(row.description)
        };

        const { error: updateError } = await supabase
          .from("vehicles")
          .update(updatePayload as never)
          .eq("id", existing.id)
          .eq("dealer_id", dealerId);

        if (updateError) {
          failed++;
          errors.push({ row: rowNumber, message: `Error al actualizar VIN ${vin}: ${updateError.message}` });
        } else {
          updated++;
          await syncVehicleBaseCosts(supabase, dealerId, existing.id, {
            purchasePrice: updatePayload.purchase_price,
            purchaseCurrency: updatePayload.purchase_currency,
            placaAmount: updatePayload.placa_amount,
            marbeteAmount: updatePayload.marbete_amount,
            co2Amount: updatePayload.co2_amount,
            date: updatePayload.acquired_at
          });
        }
      } else {
        skipped++;
      }
      continue;
    }

    // Determine unique stock number
    let stockNo = String(row.stock_no || "").trim();
    if (!stockNo || existingStockNos.has(stockNo)) {
      do {
        stockNo = `STK-${new Date().getFullYear()}-${String(nextStockIndex).padStart(4, "0")}`;
        nextStockIndex++;
      } while (existingStockNos.has(stockNo));
    }
    existingStockNos.add(stockNo);

    const rowImpuestos = calcularImpuestosVehiculo({
      cifUsd: row.cif_usd,
      tasaCambio: row.cif_exchange_rate,
      co2GPerKm: row.co2_g_km,
      anioFabricacion: row.year,
      precioLista: row.list_price,
      monedaLista: (row.list_currency || "DOP") as "DOP" | "USD"
    });

    const insertPayload = {
      dealer_id: dealerId,
      branch_id: branchId,
      stock_no: stockNo,
      vin: vin,
      make: row.make,
      model: row.model,
      year: row.year ?? null,
      color: toNullable(row.color),
      mileage: row.mileage ?? 0,
      engine: toNullable(row.engine),
      transmission: toNullable(row.transmission),
      status: row.status || "available",
      source: row.source || "purchase",
      lot_number: toNullable(row.lot_number),
      purchase_price: row.purchase_price ?? null,
      purchase_currency: row.purchase_currency || "USD",
      cif_usd: row.cif_usd ?? null,
      cif_exchange_rate: row.cif_exchange_rate ?? null,
      co2_g_km: row.co2_g_km ?? null,
      placa_amount: row.placa_amount ?? rowImpuestos.placa,
      marbete_amount: row.marbete_amount ?? rowImpuestos.marbete,
      co2_amount: row.co2_amount ?? rowImpuestos.co2,
      list_price: row.list_price ?? null,
      list_currency: row.list_currency || "DOP",
      location: toNullable(row.location),
      description: toNullable(row.description),
      acquired_at: toNullable(row.acquired_at)
    };

    const { data: inserted, error: insertError } = await supabase
      .from("vehicles")
      .insert(insertPayload as never)
      .select("id")
      .single();

    if (insertError) {
      failed++;
      errors.push({ row: rowNumber, message: `Error al insertar VIN ${vin}: ${insertError.message}` });
    } else {
      created++;
      existingByVin.set(vin, { id: inserted.id, stock_no: stockNo });
      await syncVehicleBaseCosts(supabase, dealerId, inserted.id, {
        purchasePrice: insertPayload.purchase_price,
        purchaseCurrency: insertPayload.purchase_currency,
        placaAmount: insertPayload.placa_amount,
        marbeteAmount: insertPayload.marbete_amount,
        co2Amount: insertPayload.co2_amount,
        date: insertPayload.acquired_at
      });
    }
  }

  await logAudit({
    action: "create",
    entity: "vehicle",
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

  revalidatePath("/inventory");

  const summaryMsg = `Importación completada: ${created} creados, ${updated} actualizados, ${skipped} omitidos${failed > 0 ? `, ${failed} fallidos` : ""}.`;
  return {
    success: summaryMsg
  };
});

