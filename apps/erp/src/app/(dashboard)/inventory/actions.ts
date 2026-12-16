"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient, type Currency, type VehicleStatus, type VehicleTrackingStage } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { currentDealerId, logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { calcularImpuestosVehiculo, calcularPrecioCompraDealer } from "@/lib/dgii-tax";
import { syncVehicleBaseCosts } from "@/lib/vehicle-costs-sync";
import { statusForStage, stagesForSource, VEHICLE_TRACKING_LABELS } from "@/lib/vehicle-tracking";
import { exitWorkshopError } from "@/lib/workshops";
import { EXIT_TEXT_LIMITS, cleanExitText, exitDateTimeError, exitDestinationError, exitTextLengthError, isFuelLevel, isVehicleExitReason, odometerReturnError, vehicleExitBlockReason } from "@/lib/vehicle-exits";
import { dealerLocalToIso } from "@/lib/sale-delivery";

export interface ActionResult {
  error?: string;
  success?: string;
}

const optionalMoney = z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().min(0).optional());

const vehicleSchema = z.object({
  vin: z.string().min(5, "VIN inválido").max(17),
  make: z.string().min(1, "Marca requerida"),
  model: z.string().min(1, "Modelo requerido"),
  year: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().min(1900).max(2100).optional()),
  color: z.string().optional(),
  mileage: z.coerce.number().int().min(0).default(0),
  engine: z.string().optional(),
  transmission: z.string().optional(),
  status: z.enum(["in_transit", "in_stock", "available", "reserved", "sold", "in_repair", "consigned", "in_auction", "returned", "lost"]).default("available"),
  source: z.string().default("purchase"),
  lot_number: z.string().optional(),
  purchase_price: optionalMoney,
  purchase_currency: z.enum(["DOP", "USD"]).default("USD"),
  supplier_id: z.string().optional(),
  dealer_invoice_no: z.string().optional(),
  cif_usd: optionalMoney,
  cif_exchange_rate: optionalMoney,
  co2_g_km: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().min(0).optional()),
  placa_amount: optionalMoney,
  placa_currency: z.enum(["DOP", "USD"]).default("DOP"),
  marbete_amount: optionalMoney,
  co2_amount: optionalMoney,
  co2_currency: z.enum(["DOP", "USD"]).default("DOP"),
  list_price: optionalMoney,
  list_currency: z.enum(["DOP", "USD"]).default("DOP"),
  acquired_at: z.string().optional(),
  cif_issued_at: z.string().optional(),
  arrived_at: z.string().optional(),
  location: z.string().optional(),
  branch_id: z.string().optional(),
  description: z.string().optional()
}).superRefine((value, ctx) => {
  if (value.source !== "dealer_purchase") return;
  if (!value.supplier_id) ctx.addIssue({ code: "custom", path: ["supplier_id"], message: "Dealer proveedor requerido" });
  if (!value.dealer_invoice_no?.trim()) ctx.addIssue({ code: "custom", path: ["dealer_invoice_no"], message: "NCF o factura del dealer requerida" });
  if (!value.year) ctx.addIssue({ code: "custom", path: ["year"], message: "Año de fabricación requerido" });
  if (!value.purchase_price || value.purchase_price <= 0) ctx.addIssue({ code: "custom", path: ["purchase_price"], message: "Costo total de compra inválido" });
  if (value.placa_amount === undefined) ctx.addIssue({ code: "custom", path: ["placa_amount"], message: "Monto de Primera Placa requerido" });
  if (value.co2_amount === undefined) ctx.addIssue({ code: "custom", path: ["co2_amount"], message: "Monto de CO2 requerido" });
});

function toNullable<T>(v: T | undefined): T | null {
  return v === undefined || v === "" ? null : v;
}

/** Fecha del CIF; si el usuario no la indicó pero hay CIF, se usa la de adquisición. */
function cifIssuedDate(d: z.infer<typeof vehicleSchema>) {
  return toNullable(d.cif_issued_at ?? (d.cif_usd ? d.acquired_at : undefined));
}

async function hasInvoicedSale(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, dealerId: string, vehicleId: string) {
  const { data, error } = await supabase
    .from("sale_orders")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicleId)
    .in("status", ["invoiced", "delivered"])
    .limit(1);
  if (error) return null;
  return (data?.length ?? 0) > 0;
}

async function isForeignBranch(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, dealerId: string, branchId: string | undefined) {
  if (!branchId) return false;
  const { data } = await supabase.from("branches").select("id").eq("id", branchId).eq("dealer_id", dealerId).maybeSingle();
  return !data;
}

type VehicleFinancials = {
  placaAmount: number;
  placaCurrency: Currency;
  marbeteAmount: number;
  marbeteCurrency: Currency;
  co2Amount: number;
  co2Currency: Currency;
  listPrice: number | null;
  listCurrency: Currency;
};

function calculateVehicleFinancials(d: z.infer<typeof vehicleSchema>): VehicleFinancials | { error: string } {
  if (d.source === "dealer_purchase") {
    const marbeteAmount = calcularImpuestosVehiculo({
      cifUsd: 0,
      tasaCambio: 0,
      co2GPerKm: 0,
      anioFabricacion: d.year
    }).marbete;
    const placaCurr = (d.placa_currency as Currency) || d.purchase_currency;
    const co2Curr = (d.co2_currency as Currency) || d.purchase_currency;
    const marbeteCurr = d.purchase_currency === "USD" && !d.cif_exchange_rate ? "USD" : "DOP";

    const financials = calcularPrecioCompraDealer({
      precioCompra: d.purchase_price ?? 0,
      monedaCompra: d.purchase_currency,
      tasaCambio: d.cif_exchange_rate ?? 0,
      tasas: {
        placa: { amount: d.placa_amount, currency: placaCurr },
        marbete: { amount: marbeteAmount, currency: marbeteCurr },
        co2: { amount: d.co2_amount, currency: co2Curr }
      }
    });

    if (financials.requiereTasaCambio && !financials.conversionValida) {
      return { error: "La tasa de cambio es requerida para convertir los costos de la factura del dealer si las monedas no coinciden." };
    }
    if (financials.precioLimpioConItbis <= 0) {
      return { error: "Los costos de placa, marbete y CO2 no pueden superar el total de la factura del dealer." };
    }

    return {
      placaAmount: d.placa_amount ?? 0,
      placaCurrency: placaCurr,
      marbeteAmount,
      marbeteCurrency: marbeteCurr as Currency,
      co2Amount: d.co2_amount ?? 0,
      co2Currency: co2Curr,
      listPrice: d.list_price ?? d.purchase_price ?? financials.precioLimpioConItbis,
      listCurrency: (d.list_currency as Currency) || (d.purchase_currency as Currency)
    };
  }

  const impuestos = calcularImpuestosVehiculo({
    cifUsd: d.cif_usd,
    tasaCambio: d.cif_exchange_rate,
    co2GPerKm: d.co2_g_km,
    anioFabricacion: d.year,
    precioLista: d.list_price,
    monedaLista: d.list_currency as "DOP" | "USD"
  });

  return {
    placaAmount: d.placa_amount !== undefined && !isNaN(d.placa_amount) ? d.placa_amount : impuestos.placa,
    placaCurrency: (d.placa_currency as Currency) || "DOP",
    marbeteAmount: impuestos.marbete,
    marbeteCurrency: "DOP",
    co2Amount: d.co2_amount !== undefined && !isNaN(d.co2_amount) ? d.co2_amount : impuestos.co2,
    co2Currency: (d.co2_currency as Currency) || "DOP",
    listPrice: d.list_price ?? null,
    listCurrency: d.list_currency as Currency
  };
}

async function nextPurchaseOrderNo(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string
): Promise<string> {
  const { count } = await supabase.from("purchase_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
  return `PO-${String((count ?? 0) + 1).padStart(5, "0")}`;
}

async function resolveSupplierId(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  source?: string | null,
  supplierId?: string | null,
  supplierName?: string | null,
  supplierRnc?: string | null
): Promise<string | null> {
  if (supplierId) return supplierId;

  if (supplierName && supplierName.trim()) {
    const cleanName = supplierName.trim();
    const { data: existing } = await supabase
      .from("suppliers")
      .select("id")
      .eq("dealer_id", dealerId)
      .ilike("name", cleanName)
      .maybeSingle();

    if (existing) return existing.id;

    const { data: created, error } = await supabase
      .from("suppliers")
      .insert({
        dealer_id: dealerId,
        name: cleanName,
        rnc: supplierRnc ? supplierRnc.replace(/\D/g, "") : null,
        is_dealer: source === "dealer_purchase",
        is_auction: source === "auction"
      })
      .select("id")
      .single();

    if (!error && created) return created.id;
  }

  let defaultName = "Importación Directa";
  let isDealer = false;
  let isAuction = false;

  if (source === "auction") {
    defaultName = "Subasta / Copart / Manheim";
    isAuction = true;
  } else if (source === "trade_in") {
    defaultName = "Trade-in Clientes";
  } else if (source === "dealer_purchase") {
    defaultName = "Dealer Proveedor";
    isDealer = true;
  } else if (source === "consignment") {
    defaultName = "Consignaciones";
  }

  const { data: existingDefault } = await supabase
    .from("suppliers")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("name", defaultName)
    .maybeSingle();

  if (existingDefault) return existingDefault.id;

  const { data: createdDefault } = await supabase
    .from("suppliers")
    .insert({
      dealer_id: dealerId,
      name: defaultName,
      is_dealer: isDealer,
      is_auction: isAuction
    })
    .select("id")
    .single();

  return createdDefault?.id ?? null;
}

interface SyncVehiclePOParams {
  make: string;
  model: string;
  year?: number | null;
  source?: string | null;
  purchase_price?: number | null;
  purchase_currency?: string | null;
  supplier_id?: string | null;
  supplier_name?: string | null;
  supplier_rnc?: string | null;
  dealer_invoice_no?: string | null;
  cif_exchange_rate?: number | null;
  placa_amount?: number | null;
  placa_currency?: string | null;
  marbete_amount?: number | null;
  co2_amount?: number | null;
  co2_currency?: string | null;
  date?: string | null;
}

async function syncVehiclePurchaseOrder(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  dealerId: string,
  vehicleId: string,
  p: SyncVehiclePOParams
): Promise<{ error?: string }> {
  const purchasePrice = p.purchase_price ?? 0;
  if (purchasePrice <= 0) return {};

  const supplierId = await resolveSupplierId(
    supabase,
    dealerId,
    p.source,
    p.supplier_id,
    p.supplier_name,
    p.supplier_rnc
  );

  const cur = (p.purchase_currency as Currency) || "USD";
  let subtotalCompra = purchasePrice;
  let itbisCompra = 0;

  if (p.source === "dealer_purchase") {
    const tasa = p.cif_exchange_rate || 0;
    const placa = (p.placa_currency === cur || !p.placa_currency)
      ? (p.placa_amount ?? 0)
      : cur === "USD" && tasa > 0
        ? (p.placa_amount ?? 0) / tasa
        : (p.placa_amount ?? 0) * tasa;
    const marbete = (cur === "DOP" || tasa <= 0)
      ? (p.marbete_amount ?? 0)
      : (p.marbete_amount ?? 0) / tasa;
    const co2 = (p.co2_currency === cur || !p.co2_currency)
      ? (p.co2_amount ?? 0)
      : cur === "USD" && tasa > 0
        ? (p.co2_amount ?? 0) / tasa
        : (p.co2_amount ?? 0) * tasa;

    const totalTasas = Math.round((placa + marbete + co2) * 100) / 100;
    const precioLimpioConItbis = Math.max(0, Math.round((purchasePrice - totalTasas) * 100) / 100);
    const baseImponibleSinItbis = Math.round((precioLimpioConItbis / 1.18) * 100) / 100;
    itbisCompra = Math.round((baseImponibleSinItbis * 0.18) * 100) / 100;
    subtotalCompra = Math.round((purchasePrice - itbisCompra) * 100) / 100;
  }

  const poPayload = {
    supplier_id: supplierId,
    subtotal: subtotalCompra,
    itbis: itbisCompra,
    total: purchasePrice,
    currency: cur,
    dealer_invoice_no: p.dealer_invoice_no ? p.dealer_invoice_no.trim() : null,
    status: p.source === "dealer_purchase" ? "received" as const : "placed" as const,
    placed_at: p.date || new Date().toISOString(),
    received_at: p.source === "dealer_purchase" ? (p.date || new Date().toISOString()) : null
  };
  const itemPayload = {
    amount: subtotalCompra,
    itbis: itbisCompra,
    currency: cur,
    description: `${p.make} ${p.model} ${p.year ?? ""}`.trim()
  };

  const { data: item } = await supabase
    .from("purchase_order_items")
    .select("id, purchase_order_id")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicleId)
    .maybeSingle();

  if (item) {
    const { error: poError } = await supabase
      .from("purchase_orders")
      .update(poPayload)
      .eq("id", item.purchase_order_id)
      .eq("dealer_id", dealerId);
    if (poError) return { error: poError.message };
    const { error: itemError } = await supabase
      .from("purchase_order_items")
      .update(itemPayload)
      .eq("id", item.id)
      .eq("dealer_id", dealerId);
    if (itemError) return { error: itemError.message };
    return {};
  }

  const { data: order, error: orderError } = await supabase
    .from("purchase_orders")
    .insert({ dealer_id: dealerId, po_no: await nextPurchaseOrderNo(supabase, dealerId), ...poPayload })
    .select("id")
    .single();
  if (orderError || !order) return { error: orderError?.message ?? "No se pudo crear la orden de compra." };

  const { error: itemError } = await supabase.from("purchase_order_items").insert({
    dealer_id: dealerId,
    purchase_order_id: order.id,
    vehicle_id: vehicleId,
    ...itemPayload
  });
  if (itemError) {
    await supabase.from("purchase_orders").delete().eq("id", order.id).eq("dealer_id", dealerId);
    return { error: itemError.message };
  }
  await logAudit({ action: "create", entity: "purchase_order", entityId: order.id, dealerId });
  return {};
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
  const financials = calculateVehicleFinancials(d);
  if ("error" in financials) return financials;
  if (await isForeignBranch(supabase, dealerId, d.branch_id)) return { error: "Sucursal no válida" };

  // El número de stock lo asigna el sistema (STK-AAAA-NNNN); el formulario no lo pide.
  const { data: stockNo, error: stockError } = await supabase.rpc("next_vehicle_stock_no", { p_dealer: dealerId });
  if (stockError || !stockNo) return { error: "No se pudo asignar el número de stock. Inténtalo de nuevo." };

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const uploadResult = await uploadVehiclePhotos(supabase, dealerId, stockNo, photoFiles, []);
  if (uploadResult.error) return { error: uploadResult.error };

  const { data, error } = await supabase
    .from("vehicles")
    .insert({
      dealer_id: dealerId,
      stock_no: stockNo,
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
      supplier_id: d.source === "dealer_purchase" ? d.supplier_id! : null,
      dealer_invoice_no: d.source === "dealer_purchase" ? d.dealer_invoice_no!.trim() : null,
      cif_usd: d.source === "dealer_purchase" ? null : d.cif_usd ?? null,
      cif_exchange_rate: d.cif_exchange_rate ?? null,
      cif_issued_at: d.source === "dealer_purchase" ? null : cifIssuedDate(d),
      co2_g_km: d.source === "dealer_purchase" ? null : d.co2_g_km ?? null,
      placa_amount: financials.placaAmount,
      placa_currency: financials.placaCurrency,
      marbete_amount: financials.marbeteAmount,
      co2_amount: financials.co2Amount,
      co2_currency: financials.co2Currency,
      list_price: financials.listPrice,
      list_currency: financials.listCurrency,
      acquired_at: toNullable(d.acquired_at),
      arrived_at: toNullable(d.arrived_at),
      location: toNullable(d.location),
      branch_id: toNullable(d.branch_id),
      description: toNullable(d.description),
      photos: uploadResult.photos
    })
    .select("id")
    .single();

  if (error) return { error: error.message };

  if (d.acquired_at) {
    await supabase.from("vehicle_tracking_events").insert({
      dealer_id: dealerId,
      vehicle_id: data.id,
      stage: "acquisition",
      occurred_at: d.acquired_at,
      reference: toNullable(d.dealer_invoice_no)
    });
  }

  if ((d.purchase_price ?? 0) > 0) {
    const purchaseOrder = await syncVehiclePurchaseOrder(supabase, dealerId, data.id, {
      make: d.make,
      model: d.model,
      year: d.year,
      source: d.source,
      purchase_price: d.purchase_price,
      purchase_currency: d.purchase_currency,
      supplier_id: d.supplier_id,
      dealer_invoice_no: d.dealer_invoice_no,
      cif_exchange_rate: d.cif_exchange_rate,
      placa_amount: financials.placaAmount,
      placa_currency: financials.placaCurrency,
      marbete_amount: financials.marbeteAmount,
      co2_amount: financials.co2Amount,
      co2_currency: financials.co2Currency,
      date: d.acquired_at
    });
    if (purchaseOrder.error && d.source === "dealer_purchase") {
      await supabase.from("vehicles").delete().eq("id", data.id).eq("dealer_id", dealerId);
      return purchaseOrder;
    }
  }

  const costSync = await syncVehicleBaseCosts(dealerId, data.id, {
    purchasePrice: d.purchase_price,
    purchaseCurrency: d.purchase_currency,
    exchangeRate: d.cif_exchange_rate,
    placaAmount: financials.placaAmount,
    placaCurrency: financials.placaCurrency,
    marbeteAmount: financials.marbeteAmount,
    marbeteCurrency: financials.marbeteCurrency,
    co2Amount: financials.co2Amount,
    co2Currency: financials.co2Currency,
    source: d.source,
    date: d.acquired_at
  });
  await logAudit({ action: "create", entity: "vehicle", entityId: data.id, dealerId });
  revalidatePath("/inventory");
  revalidatePath("/purchases");
  if (!costSync.success) return { error: `Vehículo ${stockNo} creado, pero sus costos no se sincronizaron: ${costSync.error}` };
  redirect(`/inventory/${data.id}`);
});

export const updateVehicleAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Vehículo requerido" };
  const parsed = vehicleSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const financials = calculateVehicleFinancials(d);
  if ("error" in financials) return financials;

  const { data: existing } = await supabase
    .from("vehicles")
    .select("stock_no, photos")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .single();
  if (!existing) return { error: "Vehículo no encontrado" };
  const hasSale = await hasInvoicedSale(supabase, dealerId, vehicleId);
  if (hasSale === null) return { error: "No se pudo verificar si el vehículo tiene una venta facturada." };
  if (d.status !== "sold" && hasSale) return { error: "El vehículo tiene una venta facturada: su estado no puede cambiar." };
  if (await isForeignBranch(supabase, dealerId, d.branch_id)) return { error: "Sucursal no válida" };

  const photoFiles = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  const uploadResult = await uploadVehiclePhotos(supabase, dealerId, existing.stock_no, photoFiles, existing.photos ?? []);
  if (uploadResult.error) return { error: uploadResult.error };

  const { error } = await supabase.from("vehicles").update({
    vin: d.vin.toUpperCase(), make: d.make, model: d.model,
    year: d.year ?? null, color: toNullable(d.color), mileage: d.mileage,
    engine: toNullable(d.engine), transmission: toNullable(d.transmission), status: d.status,
    source: d.source, lot_number: toNullable(d.lot_number), purchase_price: d.purchase_price ?? null,
    purchase_currency: d.purchase_currency as Currency,
    supplier_id: d.source === "dealer_purchase" ? d.supplier_id! : null,
    dealer_invoice_no: d.source === "dealer_purchase" ? d.dealer_invoice_no!.trim() : null,
    cif_usd: d.source === "dealer_purchase" ? null : d.cif_usd ?? null,
    cif_exchange_rate: d.cif_exchange_rate ?? null,
    cif_issued_at: d.source === "dealer_purchase" ? null : cifIssuedDate(d),
    co2_g_km: d.source === "dealer_purchase" ? null : d.co2_g_km ?? null,
    placa_amount: financials.placaAmount,
    placa_currency: financials.placaCurrency,
    marbete_amount: financials.marbeteAmount,
    co2_amount: financials.co2Amount,
    co2_currency: financials.co2Currency,
    list_price: financials.listPrice,
    list_currency: financials.listCurrency,
    acquired_at: toNullable(d.acquired_at), arrived_at: toNullable(d.arrived_at),
    location: toNullable(d.location), branch_id: toNullable(d.branch_id),
    description: toNullable(d.description), photos: uploadResult.photos
  }).eq("id", vehicleId).eq("dealer_id", dealerId);

  if (error) return { error: error.message };

  if ((d.purchase_price ?? 0) > 0) {
    const purchaseOrder = await syncVehiclePurchaseOrder(supabase, dealerId, vehicleId, {
      make: d.make,
      model: d.model,
      year: d.year,
      source: d.source,
      purchase_price: d.purchase_price,
      purchase_currency: d.purchase_currency,
      supplier_id: d.supplier_id,
      dealer_invoice_no: d.dealer_invoice_no,
      cif_exchange_rate: d.cif_exchange_rate,
      placa_amount: financials.placaAmount,
      placa_currency: financials.placaCurrency,
      marbete_amount: financials.marbeteAmount,
      co2_amount: financials.co2Amount,
      co2_currency: financials.co2Currency,
      date: d.acquired_at
    });
    if (purchaseOrder.error && d.source === "dealer_purchase") return purchaseOrder;
  }

  const costSync = await syncVehicleBaseCosts(dealerId, vehicleId, {
    purchasePrice: d.purchase_price,
    purchaseCurrency: d.purchase_currency,
    exchangeRate: d.cif_exchange_rate,
    placaAmount: financials.placaAmount,
    placaCurrency: financials.placaCurrency,
    marbeteAmount: financials.marbeteAmount,
    marbeteCurrency: financials.marbeteCurrency,
    co2Amount: financials.co2Amount,
    co2Currency: financials.co2Currency,
    source: d.source,
    date: d.acquired_at
  });
  await logAudit({ action: "update", entity: "vehicle", entityId: vehicleId, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");
  revalidatePath("/purchases");
  if (!costSync.success) return { error: `Vehículo actualizado, pero sus costos no se sincronizaron: ${costSync.error}` };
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
  const admin = createSupabaseAdminClient();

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
    admin.from("vehicle_costs").select("id", { count: "exact", head: true }).eq("vehicle_id", vehicleId).eq("dealer_id", dealerId),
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

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("vehicle_costs")
    .delete()
    .eq("id", costId)
    .eq("dealer_id", dealerId);

  if (error) return { error: error.message };
  await logAudit({ action: "delete", entity: "vehicle_cost", entityId: costId, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  return { success: "Costo eliminado" };
});

const optionalKm = (label: string) => z.preprocess(
  (value) => value === "" ? undefined : value,
  z.coerce.number({ error: `${label} no es válido` }).int(`${label} debe ser un número entero`).min(0, `${label} no puede ser negativo`).max(10000000, `${label} no es válido`).optional()
);

const exitSchema = z.object({
  vehicle_id: z.string().min(1, "Elige un vehículo"),
  reason: z.string().default("test_drive"),
  workshop_id: z.string().optional(),
  customer_name: z.string().optional(),
  customer_phone: z.string().optional(),
  driver_name: z.string().optional(),
  driver_license: z.string().trim().max(60, "La licencia no puede superar 60 caracteres").optional(),
  odometer_out: optionalKm("Kilometraje de salida"),
  fuel_out: z.string().optional(),
  expected_return_at: z.string().optional(),
  out_at: z.string().optional(),
  notes: z.string().optional(),
  from_location: z.string().optional(),
  to_location: z.string().optional(),
  handed_over_by: z.string().optional(),
  received_by: z.string().optional(),
  condition_out: z.string().optional()
});

export const createExitAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = exitSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const reason = parsed.data.reason;
  if (!isVehicleExitReason(reason)) return { error: "Motivo de salida no válido" };
  // Taller elegido (solo con taller o pintura): debe ser del dealer y estar activo. Su nombre es el destino si no se escribió otro.
  const supabase = await createSupabaseServerClient();
  const workshopRaw = toNullable(parsed.data.workshop_id?.trim());
  const workshopId = workshopRaw && workshopRaw !== "none" ? workshopRaw : null;
  const { data: workshop } = workshopId
    ? await supabase.from("workshops").select("id, name, is_active").eq("id", workshopId).eq("dealer_id", dealerId).maybeSingle()
    : { data: null };
  const workshopError = exitWorkshopError(reason, workshop, workshopId);
  if (workshopError) return { error: workshopError };
  // Ubicaciones, personas y condición son texto libre; solo el destino es obligatorio en taller, pintura y traslado interno.
  const fromLocation = cleanExitText(parsed.data.from_location);
  const toLocation = cleanExitText(parsed.data.to_location) ?? (workshop ? cleanExitText(workshop.name) : null);
  const handedOverBy = cleanExitText(parsed.data.handed_over_by);
  const receivedBy = cleanExitText(parsed.data.received_by);
  const conditionOut = cleanExitText(parsed.data.condition_out);
  const moveError = exitDestinationError(reason, toLocation)
    ?? exitTextLengthError("La ubicación de salida", fromLocation, EXIT_TEXT_LIMITS.location)
    ?? exitTextLengthError("El destino", toLocation, EXIT_TEXT_LIMITS.location)
    ?? exitTextLengthError("Quien entrega", handedOverBy, EXIT_TEXT_LIMITS.person)
    ?? exitTextLengthError("Quien recibe", receivedBy, EXIT_TEXT_LIMITS.person)
    ?? exitTextLengthError("La condición", conditionOut, EXIT_TEXT_LIMITS.condition);
  if (moveError) return { error: moveError };
  const fuelOut = toNullable(parsed.data.fuel_out);
  if (fuelOut && !isFuelLevel(fuelOut)) return { error: "Nivel de combustible no válido" };
  // Fecha y hora de salida: vacía es «ahora»; indicada a mano permite registrar un traslado que ya ocurrió.
  const now = new Date();
  const outAtRaw = toNullable(parsed.data.out_at?.trim());
  const outAt = outAtRaw ? dealerLocalToIso(outAtRaw) : null;
  if (outAtRaw && !outAt) return { error: "La fecha y hora de salida no es válida" };
  const outAtError = outAt ? exitDateTimeError("salida", outAt, now) : null;
  if (outAtError) return { error: outAtError };
  const expectedReturnRaw = toNullable(parsed.data.expected_return_at);
  const expectedReturnAt = expectedReturnRaw ? dealerLocalToIso(expectedReturnRaw) : null;
  if (expectedReturnRaw && !expectedReturnAt) return { error: "La hora esperada de regreso no es válida" };
  if (expectedReturnAt && new Date(expectedReturnAt).getTime() <= (outAt ? new Date(outAt).getTime() : now.getTime())) {
    return { error: "La hora esperada de regreso debe ser posterior a la salida" };
  }

  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id, status")
    .eq("id", parsed.data.vehicle_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };

  const { data: openExit, error: openExitError } = await supabase
    .from("vehicle_exits")
    .select("out_at")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicle.id)
    .is("returned_at", null)
    .is("voided_at", null)
    .limit(1)
    .maybeSingle();
  if (openExitError) return { error: "No se pudo verificar si el vehículo ya tiene una salida abierta." };
  const hasSale = await hasInvoicedSale(supabase, dealerId, vehicle.id);
  if (hasSale === null) return { error: "No se pudo verificar si el vehículo tiene una venta facturada." };

  const blocked = vehicleExitBlockReason({
    status: vehicle.status,
    reason,
    hasInvoicedSale: hasSale,
    openExitOutAt: openExit?.out_at ?? null
  });
  if (blocked) return { error: blocked };

  const { data: created, error } = await supabase.from("vehicle_exits").insert({
    dealer_id: dealerId,
    vehicle_id: vehicle.id,
    reason,
    workshop_id: workshop?.id ?? null,
    ...(outAt ? { out_at: outAt } : {}),
    customer_name: toNullable(parsed.data.customer_name),
    customer_phone: toNullable(parsed.data.customer_phone),
    driver_name: toNullable(parsed.data.driver_name),
    driver_license: toNullable(parsed.data.driver_license),
    odometer_out: parsed.data.odometer_out ?? null,
    fuel_out: fuelOut,
    expected_return_at: expectedReturnAt,
    notes: toNullable(parsed.data.notes),
    from_location: fromLocation,
    to_location: toLocation,
    handed_over_by: handedOverBy,
    received_by: receivedBy,
    condition_out: conditionOut
  }).select("id, conduce_no").single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "vehicle_exit", entityId: created.id, meta: { vehicle_id: vehicle.id, reason, conduce_no: created.conduce_no, from_location: fromLocation, to_location: toLocation, workshop_id: workshop?.id ?? null }, dealerId });
  revalidatePath(`/inventory/${vehicle.id}`);
  revalidatePath("/conduces");
  return { success: `Conduce ${created.conduce_no} registrado` };
});

export const returnExitAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const exitId = String(formData.get("exit_id"));
  const vehicleId = String(formData.get("vehicle_id"));
  const odometerRaw = String(formData.get("odometer_in") ?? "").trim();
  const odometerIn = odometerRaw === "" ? null : Number(odometerRaw);
  if (odometerIn !== null && (!Number.isInteger(odometerIn) || odometerIn < 0 || odometerIn > 10000000)) {
    return { error: "El kilometraje de regreso no es válido" };
  }
  const fuelIn = toNullable(String(formData.get("fuel_in") ?? "").trim());
  if (fuelIn && !isFuelLevel(fuelIn)) return { error: "Nivel de combustible no válido" };
  const returnNotes = toNullable(String(formData.get("return_notes") ?? "").trim());
  // Fecha y hora de regreso: vacía es «ahora»; indicada a mano permite registrar un regreso que ya ocurrió.
  const returnedAtRaw = String(formData.get("returned_at") ?? "").trim();
  const returnedAtManual = returnedAtRaw ? dealerLocalToIso(returnedAtRaw) : null;
  if (returnedAtRaw && !returnedAtManual) return { error: "La fecha y hora de regreso no es válida" };
  if (returnNotes && returnNotes.length > 1000) return { error: "Las notas no pueden superar 1000 caracteres" };
  // Condición al regresar y quién recibió el vehículo: texto libre y opcional.
  const returnCondition = cleanExitText(String(formData.get("return_condition") ?? ""));
  const returnReceivedBy = cleanExitText(String(formData.get("return_received_by") ?? ""));
  const returnTextError = exitTextLengthError("La condición de regreso", returnCondition, EXIT_TEXT_LIMITS.condition)
    ?? exitTextLengthError("Quien recibió el vehículo", returnReceivedBy, EXIT_TEXT_LIMITS.person);
  if (returnTextError) return { error: returnTextError };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase
    .from("vehicle_exits")
    .select("odometer_out, sale_order_id, out_at")
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!current) return { error: "El conduce no existe." };
  if (current.sale_order_id) return { error: "Este conduce se cierra al autorizar la entrega de la venta. Si se hizo por error, anúlalo." };
  const odometerError = odometerReturnError(current.odometer_out, odometerIn);
  if (odometerError) return { error: odometerError };
  const returnedAt = returnedAtManual ?? new Date().toISOString();
  const returnedAtError = returnedAtManual ? exitDateTimeError("regreso", returnedAtManual, new Date(), current.out_at) : null;
  if (returnedAtError) return { error: returnedAtError };

  const { data: updated, error } = await supabase
    .from("vehicle_exits")
    .update({ returned_at: returnedAt, odometer_in: odometerIn, fuel_in: fuelIn, return_notes: returnNotes, return_condition: returnCondition, return_received_by: returnReceivedBy })
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .is("returned_at", null)
    .is("voided_at", null)
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!updated) return { error: "El conduce no existe, ya fue devuelto o está anulado." };
  await logAudit({ action: "update", entity: "vehicle_exit", entityId: exitId, meta: { returned: true, vehicle_id: vehicleId, odometer_in: odometerIn, return_received_by: returnReceivedBy }, dealerId });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/conduces");
  revalidatePath(`/conduces/${exitId}`);
  return { success: "Vehículo devuelto" };
});

// Anular un conduce lo deja fuera de las salidas abiertas pero conserva el registro (no se borra).
export const voidExitAction = withPermission("inventory", async (formData: FormData, dealerId: string, userId: string) => {
  const exitId = String(formData.get("exit_id") ?? "");
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!exitId) return { error: "Conduce requerido" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };
  if (reason.length > 500) return { error: "El motivo no puede superar 500 caracteres" };

  const supabase = await createSupabaseServerClient();
  const { data: voided, error } = await supabase
    .from("vehicle_exits")
    .update({ voided_at: new Date().toISOString(), voided_by: userId, void_reason: reason })
    .eq("id", exitId)
    .eq("dealer_id", dealerId)
    .is("voided_at", null)
    .select("id, vehicle_id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!voided) return { error: "El conduce no existe o ya está anulado." };
  await logAudit({ action: "update", entity: "vehicle_exit", entityId: exitId, meta: { to: "voided", reason, vehicle_id: voided.vehicle_id }, dealerId });
  revalidatePath(`/inventory/${vehicleId || voided.vehicle_id}`);
  revalidatePath("/conduces");
  revalidatePath(`/conduces/${exitId}`);
  return { success: "Conduce anulado" };
}, { roles: ["owner", "admin", "manager"] });

export const updateVehicleStatusAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const vehicleId = String(formData.get("vehicle_id"));
  const status = String(formData.get("status")) as VehicleStatus;
  const supabase = await createSupabaseServerClient();
  const hasSale = await hasInvoicedSale(supabase, dealerId, vehicleId);
  if (hasSale === null) return { error: "No se pudo verificar si el vehículo tiene una venta facturada." };
  if (status !== "sold" && hasSale) return { error: "El vehículo tiene una venta facturada: su estado no puede cambiar." };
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

const trackingActionSchema = z.object({
  vehicle_id: z.string().min(1),
  stage: z.enum(["acquisition", "shipping", "customs", "taxes_paid", "arrival", "inspection", "ready_for_sale"]),
  occurred_at: z.string().min(1, "Fecha de la etapa requerida"),
  reference: z.string().optional(),
  notes: z.string().optional(),
  cost_amount: optionalMoney,
  cost_currency: z.enum(["DOP", "USD"]).default("DOP"),
  cost_concept: z.string().optional(),
  cif_usd: optionalMoney,
  cif_exchange_rate: optionalMoney,
  co2_g_km: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().min(0).optional()),
  branch_id: z.string().optional(),
  location: z.string().optional(),
  list_price: optionalMoney,
  list_currency: z.enum(["DOP", "USD"]).optional()
});

/**
 * Registra (o corrige) una etapa del ciclo del vehículo. La etapa "customs"
 * completa CIF/tasa y recalcula las tasas DGII; "arrival" fija la llegada;
 * "ready_for_sale" deja el precio de lista. El costo opcional se guarda en
 * vehicle_costs y el evento apunta a esa fila.
 */
export const recordVehicleTrackingStageAction = withPermission("inventory", async (formData: FormData, dealerId: string) => {
  const parsed = trackingActionSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const stage = d.stage as VehicleTrackingStage;
  const occurredAt = d.occurred_at.slice(0, 10);

  const supabase = await createSupabaseServerClient();
  const admin = createSupabaseAdminClient();
  const { data: vehicle } = await admin
    .from("vehicles")
    .select("id, status, source, year, purchase_price, purchase_currency, acquired_at")
    .eq("id", d.vehicle_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };

  if (!stagesForSource(vehicle.source).includes(stage)) {
    return { error: "Esa etapa no aplica al origen del vehículo." };
  }
  if (stage === "customs") {
    if (!d.cif_usd || !d.cif_exchange_rate) {
      return { error: "Indica el CIF en USD y la tasa del Banco Central para registrar la aduana." };
    }
  }
  if (stage === "arrival" && await isForeignBranch(supabase, dealerId, d.branch_id)) {
    return { error: "Sucursal no válida" };
  }

  const { data: event, error: eventError } = await supabase
    .from("vehicle_tracking_events")
    .upsert({
      dealer_id: dealerId,
      vehicle_id: vehicle.id,
      stage,
      occurred_at: occurredAt,
      reference: toNullable(d.reference),
      notes: toNullable(d.notes)
    }, { onConflict: "vehicle_id,stage" })
    .select("id")
    .single();
  if (eventError || !event) return { error: eventError?.message ?? "No se pudo registrar la etapa" };

  if ((d.cost_amount ?? 0) > 0) {
    const sourceType = `tracking_${stage}`;
    const cost = {
      type: d.cost_concept?.trim() || VEHICLE_TRACKING_LABELS[stage],
      amount: d.cost_amount!,
      currency: d.cost_currency as Currency,
      date: occurredAt,
      note: `Etapa: ${VEHICLE_TRACKING_LABELS[stage]}`
    };
    const { data: existingCost } = await admin
      .from("vehicle_costs")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicle.id)
      .eq("source_type", sourceType)
      .eq("source_id", event.id)
      .maybeSingle();

    const { data: savedCost, error: costError } = existingCost
      ? await admin.from("vehicle_costs").update(cost).eq("id", existingCost.id).eq("dealer_id", dealerId).select("id").single()
      : await admin.from("vehicle_costs").insert({
          ...cost,
          dealer_id: dealerId,
          vehicle_id: vehicle.id,
          source_type: sourceType,
          source_id: event.id
        }).select("id").single();
    if (costError) return { error: costError.message };
    if (savedCost) {
      await supabase.from("vehicle_tracking_events").update({ cost_id: savedCost.id }).eq("id", event.id);
    }
  }

  const patch: Record<string, unknown> = {};
  if (stage === "acquisition") patch.acquired_at = occurredAt;
  if (stage === "customs") {
    const impuestos = calcularImpuestosVehiculo({
      cifUsd: d.cif_usd,
      tasaCambio: d.cif_exchange_rate,
      co2GPerKm: d.co2_g_km,
      anioFabricacion: vehicle.year
    });
    patch.cif_issued_at = occurredAt;
    patch.cif_usd = d.cif_usd;
    patch.cif_exchange_rate = d.cif_exchange_rate;
    patch.co2_g_km = d.co2_g_km ?? null;
    patch.placa_amount = impuestos.placa;
    patch.placa_currency = "DOP";
    patch.marbete_amount = impuestos.marbete;
    patch.co2_amount = impuestos.co2;
    patch.co2_currency = "DOP";
  }
  if (stage === "arrival") {
    patch.arrived_at = occurredAt;
    if (d.branch_id) patch.branch_id = d.branch_id;
    if (d.location?.trim()) patch.location = d.location.trim();
  }
  if (stage === "ready_for_sale" && (d.list_price ?? 0) > 0) {
    patch.list_price = d.list_price;
    patch.list_currency = d.list_currency ?? "DOP";
  }

  const hasSale = await hasInvoicedSale(supabase, dealerId, vehicle.id);
  if (hasSale === null) return { error: "No se pudo verificar si el vehículo tiene una venta facturada." };
  const nextStatus = statusForStage(vehicle.status, stage, vehicle.source);
  if (nextStatus !== vehicle.status && !hasSale) patch.status = nextStatus;

  if (Object.keys(patch).length > 0) {
    const { error } = await supabase
      .from("vehicles")
      .update(patch as never)
      .eq("id", vehicle.id)
      .eq("dealer_id", dealerId);
    if (error) return { error: error.message };
  }

  if (stage === "customs") {
    await syncVehicleBaseCosts(dealerId, vehicle.id, {
      purchasePrice: Number(vehicle.purchase_price) || 0,
      purchaseCurrency: vehicle.purchase_currency as Currency,
      placaAmount: Number(patch.placa_amount) || 0,
      placaCurrency: "DOP",
      marbeteAmount: Number(patch.marbete_amount) || 0,
      co2Amount: Number(patch.co2_amount) || 0,
      co2Currency: "DOP",
      source: vehicle.source,
      date: vehicle.acquired_at ?? occurredAt
    });
  }

  await logAudit({ action: "update", entity: "vehicle", entityId: vehicle.id, meta: { tracking_stage: stage, occurred_at: occurredAt }, dealerId });
  revalidatePath(`/inventory/${vehicle.id}`);
  revalidatePath("/inventory");
  return { success: `Etapa "${VEHICLE_TRACKING_LABELS[stage]}" registrada` };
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

        const supplierId = await resolveSupplierId(
          supabase,
          dealerId,
          row.source,
          null,
          row.supplier_name,
          row.supplier_rnc
        );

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
          supplier_id: supplierId,
          dealer_invoice_no: toNullable(row.dealer_invoice_no),
          cif_usd: row.source === "dealer_purchase" ? null : row.cif_usd ?? null,
          cif_exchange_rate: row.cif_exchange_rate ?? null,
          co2_g_km: row.source === "dealer_purchase" ? null : row.co2_g_km ?? null,
          placa_amount: row.placa_amount ?? rowImpuestos.placa,
          placa_currency: (row.purchase_currency || "USD") as Currency,
          marbete_amount: row.marbete_amount ?? rowImpuestos.marbete,
          co2_amount: row.co2_amount ?? rowImpuestos.co2,
          co2_currency: (row.purchase_currency || "USD") as Currency,
          list_price: row.list_price ?? null,
          list_currency: row.list_currency || "DOP",
          location: toNullable(row.location),
          description: toNullable(row.description),
          ...(row.acquired_at ? { acquired_at: row.acquired_at } : {}),
          ...(row.cif_issued_at ? { cif_issued_at: row.cif_issued_at } : {}),
          ...(row.arrived_at ? { arrived_at: row.arrived_at } : {})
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
          if ((updatePayload.purchase_price ?? 0) > 0) {
            await syncVehiclePurchaseOrder(supabase, dealerId, existing.id, {
              make: updatePayload.make,
              model: updatePayload.model,
              year: updatePayload.year,
              source: updatePayload.source,
              purchase_price: updatePayload.purchase_price,
              purchase_currency: updatePayload.purchase_currency,
              supplier_id: supplierId,
              dealer_invoice_no: updatePayload.dealer_invoice_no,
              cif_exchange_rate: updatePayload.cif_exchange_rate,
              placa_amount: updatePayload.placa_amount,
              placa_currency: updatePayload.placa_currency,
              marbete_amount: updatePayload.marbete_amount,
              co2_amount: updatePayload.co2_amount,
              co2_currency: updatePayload.co2_currency,
              date: updatePayload.acquired_at
            });
          }

          await syncVehicleBaseCosts(dealerId, existing.id, {
            purchasePrice: updatePayload.purchase_price,
            purchaseCurrency: updatePayload.purchase_currency,
            placaAmount: updatePayload.placa_amount,
            placaCurrency: updatePayload.placa_currency,
            marbeteAmount: updatePayload.marbete_amount,
            co2Amount: updatePayload.co2_amount,
            co2Currency: updatePayload.co2_currency,
            source: updatePayload.source,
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

    const supplierId = await resolveSupplierId(
      supabase,
      dealerId,
      row.source,
      null,
      row.supplier_name,
      row.supplier_rnc
    );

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
      supplier_id: supplierId,
      dealer_invoice_no: toNullable(row.dealer_invoice_no),
      cif_usd: row.source === "dealer_purchase" ? null : row.cif_usd ?? null,
      cif_exchange_rate: row.cif_exchange_rate ?? null,
      co2_g_km: row.source === "dealer_purchase" ? null : row.co2_g_km ?? null,
      placa_amount: row.placa_amount ?? rowImpuestos.placa,
      placa_currency: (row.purchase_currency || "USD") as Currency,
      marbete_amount: row.marbete_amount ?? rowImpuestos.marbete,
      co2_amount: row.co2_amount ?? rowImpuestos.co2,
      co2_currency: (row.purchase_currency || "USD") as Currency,
      list_price: row.list_price ?? null,
      list_currency: row.list_currency || "DOP",
      location: toNullable(row.location),
      description: toNullable(row.description),
      acquired_at: toNullable(row.acquired_at),
      cif_issued_at: toNullable(row.cif_issued_at ?? (row.cif_usd ? row.acquired_at : undefined)),
      arrived_at: toNullable(row.arrived_at)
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

      if ((insertPayload.purchase_price ?? 0) > 0) {
        await syncVehiclePurchaseOrder(supabase, dealerId, inserted.id, {
          make: insertPayload.make,
          model: insertPayload.model,
          year: insertPayload.year,
          source: insertPayload.source,
          purchase_price: insertPayload.purchase_price,
          purchase_currency: insertPayload.purchase_currency,
          supplier_id: supplierId,
          dealer_invoice_no: insertPayload.dealer_invoice_no,
          cif_exchange_rate: insertPayload.cif_exchange_rate,
          placa_amount: insertPayload.placa_amount,
          placa_currency: insertPayload.placa_currency,
          marbete_amount: insertPayload.marbete_amount,
          co2_amount: insertPayload.co2_amount,
          co2_currency: insertPayload.co2_currency,
          date: insertPayload.acquired_at
        });
      }

      await syncVehicleBaseCosts(dealerId, inserted.id, {
        purchasePrice: insertPayload.purchase_price,
        purchaseCurrency: insertPayload.purchase_currency,
        placaAmount: insertPayload.placa_amount,
        placaCurrency: insertPayload.placa_currency,
        marbeteAmount: insertPayload.marbete_amount,
        co2Amount: insertPayload.co2_amount,
        co2Currency: insertPayload.co2_currency,
        source: insertPayload.source,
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
  revalidatePath("/purchases");

  const summaryMsg = `Importación completada: ${created} creados, ${updated} actualizados, ${skipped} omitidos${failed > 0 ? `, ${failed} fallidos` : ""}.`;
  return {
    success: summaryMsg
  };
});

export async function createQuickSupplierAction(
  _prev: ActionResult,
  formData: FormData
): Promise<ActionResult & { supplier?: { id: string; name: string } }> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) return { error: "Nombre requerido (mínimo 2 caracteres)" };

  const rnc = toNullable(String(formData.get("rnc") ?? "").trim());
  const phone = toNullable(String(formData.get("phone") ?? "").trim());
  const email = toNullable(String(formData.get("email") ?? "").trim());

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("suppliers")
    .insert({
      dealer_id: dealerId,
      name,
      rnc,
      phone,
      email,
      is_dealer: true,
      is_auction: false
    })
    .select("id, name")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Error al crear el proveedor" };
  }

  await logAudit({ action: "create", entity: "supplier", entityId: data.id, dealerId });
  revalidatePath("/inventory/new");
  revalidatePath("/purchases");

  return {
    success: "Proveedor creado exitosamente",
    supplier: {
      id: data.id,
      name: data.name
    }
  };
}

export const updateVehicleListPriceAction = withPermission("inventory", async (formData: FormData, dealerId: string): Promise<ActionResult> => {
  const vehicleId = String(formData.get("vehicle_id") ?? "").trim();
  const listPriceRaw = formData.get("list_price");
  const listCurrencyRaw = String(formData.get("list_currency") ?? "DOP").toUpperCase();

  if (!vehicleId) return { error: "ID del vehículo requerido" };

  const listPrice = Number(listPriceRaw);
  if (isNaN(listPrice) || listPrice < 0) {
    return { error: "Precio de lista inválido (debe ser mayor o igual a 0)" };
  }

  const listCurrency: Currency = listCurrencyRaw === "USD" ? "USD" : "DOP";

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("vehicles")
    .update({
      list_price: listPrice,
      list_currency: listCurrency,
      updated_at: new Date().toISOString()
    })
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId);

  if (error) {
    return { error: `Error al actualizar precio de lista: ${error.message}` };
  }

  await logAudit({
    action: "update",
    entity: "vehicle",
    entityId: vehicleId,
    dealerId,
    meta: { action_type: "update_list_price", list_price: listPrice, list_currency: listCurrency }
  });

  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/inventory");

  return { success: "Precio de lista actualizado correctamente" };
});

