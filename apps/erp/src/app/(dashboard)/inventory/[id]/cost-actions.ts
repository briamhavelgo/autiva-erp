"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import type { Database } from "@autiva/database/types";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";

const CAPITALIZATIONS = ["capitalize", "expense", "exclude"] as const;
const CURRENCIES = ["DOP", "USD"] as const;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export type EligibleVehicleCostSupplierDocument =
  Database["public"]["Functions"]["list_eligible_vehicle_cost_supplier_documents"]["Returns"][number];

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function isValidIsoDate(value: string) {
  if (!ISO_DATE_PATTERN.test(value)) return false;
  const [year = NaN, month = NaN, day = NaN] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export const addVehicleCostComponentAction = withPermission("inventory.costs", async (formData: FormData, dealerId: string, userId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const concept = String(formData.get("concept") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const currency = String(formData.get("currency") ?? "DOP");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0);
  const capitalization = String(formData.get("capitalization") ?? "capitalize");
  const documentRef = String(formData.get("document_ref") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const incurredAtRaw = String(formData.get("incurred_at") ?? "").trim();
  const incurredAt = incurredAtRaw || new Date().toISOString().slice(0, 10);

  if (!vehicleId) return { error: "Vehículo no encontrado" };
  if (!concept.trim()) return { error: "Concepto de costo inválido" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Importe inválido" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  if (!CAPITALIZATIONS.includes(capitalization as (typeof CAPITALIZATIONS)[number])) return { error: "Clasificación inválida" };
  if (currency === "USD" && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) return { error: "Tasa de cambio requerida" };
  if (!isValidIsoDate(incurredAt)) return { error: "Fecha del costo inválida" };

  const supabase = await createSupabaseServerClient();
  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };

  const { data: costType } = await supabase
    .from("vehicle_cost_types")
    .select("code, is_active")
    .eq("dealer_id", dealerId)
    .eq("code", concept)
    .maybeSingle();
  if (!costType || !costType.is_active) {
    return { error: "Concepto de costo inválido o inactivo" };
  }

  const baseAmount = currency === "USD" ? round2(amount * exchangeRate) : round2(amount);
  const { data, error } = await createSupabaseAdminClient()
    .from("vehicle_cost_components")
    .insert({
      dealer_id: dealerId,
      vehicle_id: vehicleId,
      concept,
      amount: round2(amount),
      currency: currency as "DOP" | "USD",
      base_amount: baseAmount,
      exchange_rate: currency === "USD" ? exchangeRate : null,
      capitalization,
      validation_status: "pending",
      policy_version: "c05-draft-v1",
      incurred_at: incurredAt,
      document_ref: documentRef,
      notes,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({
    action: "create",
    entity: "vehicle_cost_component",
    entityId: data.id,
    meta: { vehicle_id: vehicleId, concept, base_amount: baseAmount, validation_status: "pending", incurred_at: incurredAt },
    dealerId
  });
  revalidateVehicle(vehicleId);
  revalidatePath("/reports/profitability");
  return { success: "Costo registrado; queda pendiente de validar" };
});

export const listEligibleVehicleCostSupplierDocumentsAction = withPermission("finance.profitability", async (formData: FormData, dealerId: string) => {
  const componentId = String(formData.get("component_id") ?? "").trim();
  if (!UUID_PATTERN.test(componentId)) return { error: "Componente de costo inválido" };

  const { data, error } = await createSupabaseAdminClient().rpc("list_eligible_vehicle_cost_supplier_documents", {
    p_dealer_id: dealerId,
    p_component_id: componentId
  });
  if (error) return { error: error.message };
  return { options: data ?? [] };
});

export const validateVehicleCostComponentAction = withPermission("finance.profitability", async (formData: FormData, dealerId: string, userId: string) => {
  const componentId = String(formData.get("component_id") ?? "");
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const mode = String(formData.get("settlement_mode") ?? "accounts_payable");
  const cashBoxId = String(formData.get("cash_box_id") ?? "").trim() || null;
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim() || null;
  const supplierTaxDocumentId = String(formData.get("supplier_tax_document_id") ?? "").trim() || null;
  const reason = String(formData.get("reason") ?? "").trim() || null;
  if (!componentId || !vehicleId) return { error: "Costo no encontrado" };

  const linkSupplierDocument = mode === "link_supplier_document";
  if (linkSupplierDocument && !supplierTaxDocumentId) return { error: "Selecciona una factura 606 elegible para vincular" };
  if (supplierTaxDocumentId && !linkSupplierDocument) return { error: "Usa el modo de vinculación para seleccionar una factura 606" };
  if (!["accounts_payable", "cash", "bank", "already_posted", "link_supplier_document", "exclude_without_supplier_document"].includes(mode)) {
    return { error: "Forma de validación inválida" };
  }

  const alreadyPosted = mode === "already_posted" || linkSupplierDocument;
  if ((mode === "exclude_without_supplier_document" || (mode === "already_posted" && !supplierTaxDocumentId)) && !reason) {
    return { error: "El motivo de la decisión es obligatorio." };
  }
  const paymentChannel = mode === "cash" || mode === "bank" ? mode : "accounts_payable";

  const { data, error } = await createSupabaseAdminClient().rpc("decide_vehicle_cost_component", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_component_id: componentId,
    p_vehicle_id: vehicleId,
    p_payment_channel: paymentChannel,
    p_cash_box_id: paymentChannel === "cash" ? cashBoxId : null,
    p_bank_account_id: paymentChannel === "bank" ? bankAccountId : null,
    p_supplier_tax_document_id: supplierTaxDocumentId,
    p_already_posted: alreadyPosted,
      p_reason: reason
  });
  if (error || !data) return { error: error?.message ?? "No se pudo validar el costo" };

  revalidateVehicle(vehicleId);
  revalidatePath("/reports/profitability");
  revalidatePath("/accounting");
  return {
    success: supplierTaxDocumentId
      ? "Vínculo guardado con evidencia posteada"
      : mode === "exclude_without_supplier_document"
        ? "Exclusión validada"
      : "Costo validado y contabilizado"
  };
});

export const resolveVehicleCostSupplierDocumentLinkAction = withPermission("finance.profitability", async (formData: FormData, dealerId: string, userId: string) => {
  const componentId = String(formData.get("component_id") ?? "").trim();
  const vehicleId = String(formData.get("vehicle_id") ?? "").trim();
  const expectedSupplierTaxDocumentId = String(formData.get("expected_supplier_tax_document_id") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const confirmation = String(formData.get("confirmation") ?? "");

  if (![dealerId, userId, componentId, vehicleId].every((value) => UUID_PATTERN.test(value))) return { error: "IDs del costo inválidos." };
  if (!expectedSupplierTaxDocumentId) return { error: "El vínculo activo no está disponible. Recarga el costo antes de resolverlo." };
  if (!UUID_PATTERN.test(expectedSupplierTaxDocumentId)) return { error: "El UUID esperado de la factura es inv?lido." };
  if (!reason) return { error: "El motivo de la resolución es obligatorio." };
  if (confirmation !== "confirm") return { error: "Confirma que quieres desligar el vínculo." };

  const { data, error } = await createSupabaseAdminClient().rpc("resolve_vehicle_cost_supplier_document_link", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_component_id: componentId,
    p_vehicle_id: vehicleId,
    p_expected_supplier_tax_document_id: expectedSupplierTaxDocumentId,
    p_reason: reason
  });
  if (error) {
    return {
      error: error.code === "23514"
        ? `${error.message} Recarga la página antes de volver a resolver el vínculo.`
        : error.message
    };
  }
  if (!data) return { error: "No se pudo resolver el vínculo del costo" };

  revalidateVehicle(vehicleId);
  revalidatePath("/reports/profitability");
  revalidatePath("/accounting");
  return { success: "V?nculo desligado y costo devuelto a pendiente" };
});

export const addProfitabilityAdjustmentAction = withPermission("finance.profitability", async (formData: FormData, dealerId: string, userId: string) => {
  const profitabilityId = String(formData.get("profitability_id") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const reason = String(formData.get("reason") ?? "").trim();
  if (!profitabilityId) return { error: "Venta no encontrada" };
  if (!Number.isFinite(amount) || amount === 0) return { error: "Importe de ajuste inválido" };
  if (!reason) return { error: "Motivo del ajuste requerido" };

  const { data, error } = await createSupabaseAdminClient()
    .from("sale_profitability_adjustments")
    .insert({
      dealer_id: dealerId,
      profitability_id: profitabilityId,
      amount: round2(amount),
      reason,
      created_by: userId
    })
    .select("id")
    .single();
  if (error) return { error: error.message };

  await logAudit({ action: "create", entity: "sale_profitability_adjustment", entityId: data.id, meta: { profitability_id: profitabilityId, amount: round2(amount), reason }, dealerId });
  revalidatePath("/reports/profitability");
  return { success: "Ajuste de margen registrado" };
});
