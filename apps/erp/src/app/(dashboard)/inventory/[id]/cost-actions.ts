"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

const COST_CONCEPTS = ["purchase", "freight", "insurance", "customs", "non_recoverable_tax", "transport", "repair", "other"] as const;
const CAPITALIZATIONS = ["capitalize", "expense", "exclude"] as const;
const CURRENCIES = ["DOP", "USD"] as const;

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

export const addVehicleCostComponentAction = withPermission("inventory", async (formData: FormData, dealerId: string, userId: string) => {
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const concept = String(formData.get("concept") ?? "");
  const amount = Number(formData.get("amount") ?? 0);
  const currency = String(formData.get("currency") ?? "DOP");
  const exchangeRate = Number(formData.get("exchange_rate") ?? 0);
  const capitalization = String(formData.get("capitalization") ?? "capitalize");
  const documentRef = String(formData.get("document_ref") ?? "").trim() || null;
  const notes = String(formData.get("notes") ?? "").trim() || null;

  if (!vehicleId) return { error: "Vehículo no encontrado" };
  if (!COST_CONCEPTS.includes(concept as (typeof COST_CONCEPTS)[number])) return { error: "Concepto de costo inválido" };
  if (!Number.isFinite(amount) || amount <= 0) return { error: "Importe inválido" };
  if (!CURRENCIES.includes(currency as (typeof CURRENCIES)[number])) return { error: "Moneda inválida" };
  if (!CAPITALIZATIONS.includes(capitalization as (typeof CAPITALIZATIONS)[number])) return { error: "Clasificación inválida" };
  if (currency === "USD" && (!Number.isFinite(exchangeRate) || exchangeRate <= 0)) return { error: "Tasa de cambio requerida" };

  const supabase = await createSupabaseServerClient();
  const { data: vehicle } = await supabase
    .from("vehicles")
    .select("id")
    .eq("id", vehicleId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };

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
    meta: { vehicle_id: vehicleId, concept, base_amount: baseAmount, validation_status: "pending" },
    dealerId
  });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/reports/profitability");
  return { success: "Costo registrado; queda pendiente de validar" };
});

export const validateVehicleCostComponentAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
  const componentId = String(formData.get("component_id") ?? "");
  const vehicleId = String(formData.get("vehicle_id") ?? "");
  const mode = String(formData.get("settlement_mode") ?? "accounts_payable");
  const cashBoxId = String(formData.get("cash_box_id") ?? "").trim() || null;
  const bankAccountId = String(formData.get("bank_account_id") ?? "").trim() || null;
  const supplierTaxDocumentId = String(formData.get("supplier_tax_document_id") ?? "").trim() || null;
  if (!componentId || !vehicleId) return { error: "Costo no encontrado" };

  const alreadyPosted = mode === "already_posted" || Boolean(supplierTaxDocumentId);
  const paymentChannel = mode === "cash" || mode === "bank" ? mode : "accounts_payable";

  const { data, error } = await createSupabaseAdminClient().rpc("validate_vehicle_cost_component", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_component_id: componentId,
    p_vehicle_id: vehicleId,
    p_payment_channel: paymentChannel,
    p_cash_box_id: paymentChannel === "cash" ? cashBoxId : null,
    p_bank_account_id: paymentChannel === "bank" ? bankAccountId : null,
    p_supplier_tax_document_id: supplierTaxDocumentId,
    p_already_posted: alreadyPosted
  });
  if (error || !data) return { error: error?.message ?? "No se pudo validar el costo" };

  await logAudit({
    action: "update",
    entity: "vehicle_cost_component",
    entityId: componentId,
    meta: { to: "validated", mode, supplier_tax_document_id: supplierTaxDocumentId },
    dealerId
  });
  revalidatePath(`/inventory/${vehicleId}`);
  revalidatePath("/reports/profitability");
  revalidatePath("/accounting");
  return { success: "Costo validado y contabilizado" };
});

export const addProfitabilityAdjustmentAction = withPermission("finance", async (formData: FormData, dealerId: string, userId: string) => {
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
