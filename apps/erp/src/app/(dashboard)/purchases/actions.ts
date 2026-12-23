"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient, type Currency } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { z } from "zod";
import { isValidCountryCode } from "@/lib/dgii-609-catalog";
import { parseConsignmentTerms } from "@/lib/consignment-terms";
import { validateSaleFeePolicyEvidenceFile } from "@/lib/sale-fee-policy-evidence";
import { parseSettlementPayment, settlementErrorMessage } from "@/lib/consignment-settlement";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";

export interface ActionResult {
  error?: string;
  success?: string;
  signedUrl?: string;
}

function toNull(v: string | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

const purchaseOrderSupportType = z.enum(["dealer_invoice", "purchase_agreement", "other"]);

export const uploadPurchaseOrderSupportAction = withPermission("purchases.supports", async (formData, dealerId, userId): Promise<ActionResult> => {
  const purchaseOrderId = String(formData.get("purchase_order_id") ?? "");
  const supportType = purchaseOrderSupportType.safeParse(formData.get("support_type"));
  const reference = String(formData.get("reference") ?? "").trim();
  const file = formData.get("file");
  if (!z.string().uuid().safeParse(purchaseOrderId).success) return { error: "Orden de compra inválida" };
  if (!supportType.success) return { error: "Tipo de soporte inválido" };
  if (reference.length > 200) return { error: "La referencia no puede superar 200 caracteres" };
  if (!(file instanceof File)) return { error: "Adjunta un archivo en PDF, XML, JPG o PNG (máximo 10 MB)" };

  const validatedFile = await validateSaleFeePolicyEvidenceFile(file);
  if (!validatedFile) return { error: "Formato no válido; adjunta un PDF, XML, JPG o PNG de máximo 10 MB" };

  const supabase = await createSupabaseServerClient();
  const { data: purchaseOrder } = await supabase.from("purchase_orders")
    .select("id")
    .eq("id", purchaseOrderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!purchaseOrder) return { error: "La orden de compra no pertenece a este concesionario" };

  const id = randomUUID();
  const path = `${dealerId}/purchases/${purchaseOrderId}/${id}.${validatedFile.extension}`;
  const admin = createSupabaseAdminClient();
  const { error: uploadError } = await admin.storage.from("tax-documents").upload(path, file, {
    contentType: validatedFile.mime,
    upsert: false
  });
  if (uploadError) return { error: `No se pudo guardar el soporte: ${uploadError.message}` };

  const { data, error } = await admin.from("purchase_order_support_documents").insert({
    id,
    dealer_id: dealerId,
    purchase_order_id: purchaseOrderId,
    support_type: supportType.data,
    reference: reference || null,
    source_file_path: path,
    source_mime: validatedFile.mime,
    status: "active",
    created_by: userId
  }).select("id").maybeSingle();
  if (error || !data) {
    const { error: cleanupError } = await admin.storage.from("tax-documents").remove([path]);
    if (cleanupError) return { error: `No se guardó el registro (${error?.message ?? "sin confirmación"}) y no se pudo limpiar el archivo temporal (${cleanupError.message}).` };
    return { error: error?.message ?? "No se pudo confirmar el registro del soporte" };
  }

  await logAudit({ action: "create", entity: "purchase_order_support_document", entityId: id, dealerId });
  revalidatePath("/purchases");
  return { success: "Soporte agregado a la orden" };
});

export const voidPurchaseOrderSupportAction = withPermission("purchases.supports", async (formData, dealerId, userId): Promise<ActionResult> => {
  const id = String(formData.get("support_document_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!z.string().uuid().safeParse(id).success) return { error: "Soporte no encontrado" };
  if (reason.length < 5 || reason.length > 1000) return { error: "Indica un motivo de anulación de 5 a 1000 caracteres" };

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("purchase_order_support_documents").update({
    status: "voided",
    void_reason: reason,
    voided_at: new Date().toISOString(),
    voided_by: userId
  })
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .eq("status", "active")
    .select("id")
    .maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "El soporte no existe o ya fue anulado" };

  await logAudit({ action: "status_change", entity: "purchase_order_support_document", entityId: id, meta: { status: "voided", reason }, dealerId });
  revalidatePath("/purchases");
  return { success: "Soporte anulado; el archivo se conserva" };
});

export const createPurchaseOrderSupportDownloadUrlAction: (previousState: ActionResult, formData: FormData) => Promise<ActionResult> = withPermission("purchases.supports", async (formData, dealerId): Promise<ActionResult> => {
  const id = String(formData.get("support_document_id") ?? "");
  if (!z.string().uuid().safeParse(id).success) return { error: "Soporte no encontrado" };

  const admin = createSupabaseAdminClient();
  const { data: document, error } = await admin.from("purchase_order_support_documents")
    .select("source_file_path")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (error || !document) return { error: error?.message ?? "Soporte no encontrado" };
  if (!document.source_file_path.startsWith(`${dealerId}/purchases/`)) {
    return { error: "La ruta del soporte no pertenece a este concesionario" };
  }

  const { data, error: signedUrlError } = await admin.storage.from("tax-documents")
    .createSignedUrl(document.source_file_path, 60, { download: true });
  if (signedUrlError || !data) return { error: signedUrlError?.message ?? "No se pudo preparar la descarga" };
  return { signedUrl: data.signedUrl };
});

export const createSupplierAction = withPermission("purchases.suppliers", async (formData, dealerId) => {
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
});

export const updateSupplierAction = withPermission("purchases.suppliers", async (formData, dealerId) => {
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
});

export const createPurchaseOrderAction = withPermission("purchases.create_order", async (formData, dealerId) => {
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
  const { data: supplier } = await supabase.from("suppliers").select("id").eq("id", supplierId).eq("dealer_id", dealerId).maybeSingle();
  if (!supplier) return { error: "Proveedor no encontrado" };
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
      notes: toNull(String(formData.get("notes") ?? "")),
      placed_at: new Date().toISOString()
    })
    .select("id")
    .single();
  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "purchase_order", entityId: data.id, dealerId });
  revalidatePath("/purchases");
  return { success: "Orden de compra creada" };
});

export const updatePurchaseOrderAction = withPermission("purchases.edit_order", async (formData, dealerId) => {
  const purchaseOrderId = String(formData.get("purchase_order_id") ?? "");
  const supplierId = String(formData.get("supplier_id") ?? "");
  const total = Number(formData.get("total") ?? 0);
  const itbis = Number(formData.get("itbis") ?? 0);
  const currency = String(formData.get("currency") ?? "USD") as Currency;
  const status = String(formData.get("status") ?? "");
  if (!purchaseOrderId) return { error: "Orden de compra no encontrada" };
  if (!supplierId) return { error: "Proveedor requerido" };
  if (!Number.isFinite(total) || total <= 0) return { error: "Total inválido" };
  if (!Number.isFinite(itbis) || itbis < 0 || itbis > total) return { error: "ITBIS inválido" };
  if (!["draft", "placed", "received", "cancelled"].includes(status)) return { error: "Estado inválido" };
  if (currency !== "DOP" && currency !== "USD") return { error: "Moneda inválida" };

  const supabase = await createSupabaseServerClient();
  const { data: supplier } = await supabase.from("suppliers").select("id").eq("id", supplierId).eq("dealer_id", dealerId).maybeSingle();
  if (!supplier) return { error: "Proveedor no encontrado" };
  const { data: current, error: currentError } = await supabase
    .from("purchase_orders")
    .select("id, placed_at, received_at")
    .eq("id", purchaseOrderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (currentError || !current) return { error: currentError?.message ?? "Orden de compra no encontrada" };

  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("purchase_orders")
    .update({
      supplier_id: supplierId,
      subtotal: Math.round((total - itbis) * 100) / 100,
      itbis,
      total,
      currency,
      dealer_invoice_no: toNull(String(formData.get("dealer_invoice_no") ?? "")),
      notes: toNull(String(formData.get("notes") ?? "")),
      status: status as "draft" | "placed" | "received" | "cancelled",
      placed_at: status === "draft" ? current.placed_at : current.placed_at ?? now,
      received_at: status === "received" ? current.received_at ?? now : current.received_at
    })
    .eq("id", purchaseOrderId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar la orden de compra" };
  await logAudit({ action: "update", entity: "purchase_order", entityId: purchaseOrderId, dealerId, meta: { status } });
  revalidatePath("/purchases");
  revalidatePath("/impuestos/606");
  return { success: "Orden de compra actualizada" };
});

export const createAuctionAction = withPermission("purchases.auctions", async (formData, dealerId) => {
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
});

export const updateAuctionStatusAction = withPermission("purchases.auctions", async (formData, dealerId) => {
  const auctionId = String(formData.get("auction_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!auctionId) return { error: "Subasta no encontrada" };
  if (!["pending", "bid", "won", "lost"].includes(status)) return { error: "Estado de subasta inválido" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("auctions")
    .update({ status: status as "pending" | "bid" | "won" | "lost" })
    .eq("id", auctionId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "Subasta no encontrada" };
  await logAudit({ action: "status_change", entity: "auction", entityId: auctionId, dealerId, meta: { status } });
  revalidatePath("/purchases");
  return { success: "Estado de subasta actualizado" };
});

function todayInDealerZone(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Santo_Domingo" }).format(new Date());
}

export const createConsignmentAction = withPermission("purchases.consignments", async (formData, dealerId) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  if (!vehicleId) return { error: "Selecciona el vehículo" };
  const parsed = parseConsignmentTerms(formData, todayInDealerZone());
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data: vehicle } = await supabase.from("vehicles").select("id").eq("id", vehicleId).eq("dealer_id", dealerId).maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };
  const { data, error } = await supabase
    .from("consignments")
    .insert({ dealer_id: dealerId, vehicle_id: vehicleId, ...parsed.terms })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { error: "Este vehículo ya tiene una consignación registrada" };
    return { error: error.message };
  }
  if (data) {
    await supabase.from("vehicles").update({ status: "consigned" }).eq("id", vehicleId).eq("dealer_id", dealerId);
  }
  await logAudit({ action: "create", entity: "consignment", entityId: data?.id, dealerId });
  revalidatePath("/purchases");
  revalidateVehicle(vehicleId);
  return { success: "Consignación registrada" };
});

export const updateConsignmentTermsAction = withPermission("purchases.consignments", async (formData, dealerId) => {
  const consignmentId = String(formData.get("consignment_id") ?? "");
  if (!consignmentId) return { error: "Consignación no encontrada" };
  const parsed = parseConsignmentTerms(formData, todayInDealerZone());
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data: current } = await supabase
    .from("consignments")
    .select("id, status")
    .eq("id", consignmentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!current) return { error: "Consignación no encontrada" };
  // Vendida o devuelta ya sirve de base para la liquidación: sus condiciones no se reescriben.
  if (current.status !== "in") return { error: "Solo se pueden editar las condiciones de una consignación vigente" };

  const { data, error } = await supabase
    .from("consignments")
    .update(parsed.terms)
    .eq("id", consignmentId)
    .eq("dealer_id", dealerId)
    .eq("status", "in")
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar la consignación" };
  await logAudit({ action: "update", entity: "consignment", entityId: consignmentId, dealerId });
  revalidatePath("/purchases");
  return { success: "Condiciones de la consignación actualizadas" };
});

// Calcula y guarda la liquidación al propietario de una unidad consignada ya vendida.
// El cálculo vive en el RPC (precio de la orden − comisión de la consignación); es idempotente.
export const createConsignmentSettlementAction = withPermission("finance.consignment_settlements", async (formData, dealerId, userId) => {
  const consignmentId = String(formData.get("consignment_id") ?? "");
  if (!consignmentId) return { error: "Consignación no encontrada" };

  // Finanzas puede no leer órdenes de venta; la lectura va con el cliente de servicio, acotada al dealer.
  const admin = createSupabaseAdminClient();
  const { data: consignment } = await admin
    .from("consignments")
    .select("id, vehicle_id, status")
    .eq("id", consignmentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!consignment) return { error: "Consignación no encontrada" };
  if (consignment.status !== "sold") {
    return { error: "La consignación aún no figura como vendida. Factura la orden antes de liquidar." };
  }

  const { data: order } = await admin
    .from("sale_orders")
    .select("id")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", consignment.vehicle_id)
    .in("status", ["confirmed", "invoiced", "delivered"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!order) return { error: "No hay una orden de venta confirmada para esta unidad" };

  const { data: settlementId, error } = await admin.rpc("create_consignment_settlement", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_sale_order_id: order.id
  });
  if (error || !settlementId) return { error: settlementErrorMessage(error) };

  await logAudit({ action: "create", entity: "consignment_settlement", entityId: settlementId, dealerId, meta: { consignment_id: consignmentId, sale_order_id: order.id } });
  revalidatePath("/purchases");
  return { success: "Liquidación al propietario calculada" };
});

// Registra un pago (parcial o total) al propietario desde una caja abierta o una cuenta bancaria.
export const payConsignmentSettlementAction = withPermission("finance.consignment_settlements", async (formData, dealerId, userId) => {
  const parsed = parseSettlementPayment(formData, todayInDealerZone());
  if (!parsed.ok) return { error: parsed.error };
  const p = parsed.payment;

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("pay_consignment_settlement", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: p.payment_id,
    p_settlement_id: p.settlement_id,
    p_amount: p.amount,
    p_payment_date: p.payment_date,
    p_method: p.method,
    p_cash_box_id: p.cash_box_id,
    p_bank_account_id: p.bank_account_id,
    p_note: p.note,
    p_exchange_rate: p.exchange_rate
  });
  if (error) return { error: settlementErrorMessage(error, "No se pudo registrar el pago.") };

  await logAudit({ action: "create", entity: "consignment_settlement_payment", dealerId, meta: { settlement_id: p.settlement_id, amount: p.amount, method: p.method } });
  revalidatePath("/purchases");
  revalidatePath("/finance");
  return { success: "Pago al propietario registrado" };
});

// Anula un pago: reversa su movimiento de caja/banco y reabre la liquidación si estaba pagada.
export const voidConsignmentSettlementPaymentAction = withPermission("finance.consignment_settlements", async (formData, dealerId, userId) => {
  const paymentId = String(formData.get("payment_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const reversalCashBoxId = String(formData.get("reversal_cash_box_id") ?? "").trim() || null;
  if (!paymentId) return { error: "Selecciona el pago que se anula" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("void_consignment_settlement_payment", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_payment_id: paymentId,
    p_reason: reason,
    p_reversal_cash_box_id: reversalCashBoxId
  });
  if (error) return { error: settlementErrorMessage(error, "No se pudo anular el pago.") };

  await logAudit({ action: "status_change", entity: "consignment_settlement_payment", entityId: paymentId, dealerId, meta: { status: "void", reason } });
  revalidatePath("/purchases");
  revalidatePath("/finance");
  return { success: "Pago anulado" };
});

// Anula una liquidación sin pagos activos (p. ej. se calculó con datos erróneos).
export const voidConsignmentSettlementAction = withPermission("finance.consignment_settlements", async (formData, dealerId, userId) => {
  const settlementId = String(formData.get("settlement_id") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!settlementId) return { error: "Liquidación no encontrada" };
  if (reason.length < 5) return { error: "Indica un motivo de al menos cinco caracteres" };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("void_consignment_settlement", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_settlement_id: settlementId,
    p_reason: reason
  });
  if (error) return { error: settlementErrorMessage(error, "No se pudo anular la liquidación.") };

  await logAudit({ action: "status_change", entity: "consignment_settlement", entityId: settlementId, dealerId, meta: { status: "void", reason } });
  revalidatePath("/purchases");
  return { success: "Liquidación anulada" };
});

export const updateConsignmentStatusAction = withPermission("purchases.consignments", async (formData, dealerId) => {
  const consignmentId = String(formData.get("consignment_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!consignmentId) return { error: "Consignación no encontrada" };
  if (status === "sold") {
    return { error: "El estado «Vendida» se asigna automáticamente al facturar la venta." };
  }
  if (!["in", "returned"].includes(status)) return { error: "Estado de consignación inválido" };

  const supabase = await createSupabaseServerClient();
  const { data: current, error: currentError } = await supabase
    .from("consignments")
    .select("id, status, vehicle_id")
    .eq("id", consignmentId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (currentError || !current) return { error: currentError?.message ?? "Consignación no encontrada" };
  if (current.status === "sold") {
    return { error: "Una consignación ya vendida no puede cambiar de estado manualmente." };
  }

  const { data, error } = await supabase
    .from("consignments")
    .update({ status: status as "in" | "returned" })
    .eq("id", consignmentId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "Consignación no encontrada" };
  await logAudit({ action: "status_change", entity: "consignment", entityId: consignmentId, dealerId, meta: { status } });
  revalidatePath("/purchases");
  revalidateVehicle(current.vehicle_id);
  return { success: "Estado de consignación actualizado" };
});
