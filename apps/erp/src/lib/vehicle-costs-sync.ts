import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Currency, Database } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { resolveVehicleFees } from "./vehicle-fee-policy";

export interface SyncVehicleBaseCostsParams {
  purchasePrice?: number | null;
  purchaseCurrency?: Currency | string | null;
  placaAmount?: number | null;
  placaCurrency?: Currency | string | null;
  marbeteAmount?: number | null;
  marbeteCurrency?: Currency | string | null;
  co2Amount?: number | null;
  co2Currency?: Currency | string | null;
  exchangeRate?: number | null;
  source?: string | null;
  date?: string | null;
}

interface CostDefinition {
  sourceType: string;
  type: string;
  amount: number;
  currency: Currency;
  note: string;
}

function feeAmountString(value: number | null | undefined): string {
  const amount = value ?? 0;
  if (!Number.isFinite(amount) || amount < 0) throw new Error("Monto de cargo inválido");
  return (Math.round(amount * 100) / 100).toFixed(2);
}

/**
 * Sincroniza de forma idempotente los costos base de un vehículo
 * (Costo de compra, 1ra Placa, Marbete, Emisiones CO2) en la tabla vehicle_costs.
 */
export async function syncVehicleBaseCosts(
  dealerId: string,
  vehicleId: string,
  params: SyncVehicleBaseCostsParams
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: vehicle, error: vehicleError } = await admin
      .from("vehicles")
      .select("id")
      .eq("id", vehicleId)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (vehicleError || !vehicle) {
      return { success: false, error: vehicleError?.message ?? "Vehículo no encontrado" };
    }

    const baseDate = params.date && params.date.trim()
      ? params.date.trim().slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    const purchaseCurr = ((params.purchaseCurrency as Currency) || "USD") as Currency;
    const dealerPurchase = params.source === "dealer_purchase";
    const placaCurr = ((params.placaCurrency as Currency) || "DOP") as Currency;
    const marbeteCurr = ((params.marbeteCurrency as Currency) || (dealerPurchase ? purchaseCurr : "DOP")) as Currency;
    const co2Curr = ((params.co2Currency as Currency) || "DOP") as Currency;
    const resolvedFees = dealerPurchase
      ? resolveVehicleFees({
          source: params.source ?? "dealer_purchase",
          currency: purchaseCurr,
          exchangeRate: params.exchangeRate == null ? null : String(params.exchangeRate),
          fees: [
            { concept: "placa", amount: feeAmountString(params.placaAmount), currency: placaCurr, mode: "included" },
            { concept: "marbete", amount: feeAmountString(params.marbeteAmount), currency: marbeteCurr, mode: "included" },
            { concept: "co2", amount: feeAmountString(params.co2Amount), currency: co2Curr, mode: "included" }
          ]
        })
      : null;
    const totalFeesCents = (resolvedFees?.fees ?? []).reduce(
      (total, fee) => total + BigInt(fee.amount.replace(".", "")),
      0n
    );
    if (totalFeesCents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("El total de cargos supera el límite de cálculo seguro");
    const totalFees = Number(totalFeesCents) / 100;
    const purchaseAmount = dealerPurchase
      ? Math.max(0, Math.round(((Number(params.purchasePrice) || 0) - totalFees) * 100) / 100)
      : Number(params.purchasePrice) || 0;

    const costsToSync: CostDefinition[] = [
      {
        sourceType: "vehicle_purchase",
        type: "Compra",
        amount: purchaseAmount,
        currency: purchaseCurr,
        note: dealerPurchase ? "Costo neto de adquisición del vehículo (Factura − Tasas)" : "Costo de adquisición del vehículo"
      },
      {
        sourceType: "vehicle_tax_placa",
        type: "Primera Placa",
        amount: Number(params.placaAmount) || 0,
        currency: placaCurr,
        note: dealerPurchase ? "Primera Placa según factura del dealer" : "Primera Placa DGII (17% CIF)"
      },
      {
        sourceType: "vehicle_tax_marbete",
        type: "Marbete",
        amount: Number(params.marbeteAmount) || 0,
        currency: marbeteCurr,
        note: "Marbete DGII"
      },
      {
        sourceType: "vehicle_tax_co2",
        type: "Emisiones CO2",
        amount: Number(params.co2Amount) || 0,
        currency: co2Curr,
        note: dealerPurchase ? "Emisiones CO2 según factura del dealer" : "Impuesto Emisiones CO2 DGII"
      }
    ];

    // Consultamos los costos existentes del vehículo vinculados a estas fuentes automáticas
    const { data: existingCosts, error: fetchErr } = await admin
      .from("vehicle_costs")
      .select("id, source_type, amount, currency")
      .eq("dealer_id", dealerId)
      .eq("vehicle_id", vehicleId)
      .in("source_type", costsToSync.map((c) => c.sourceType));

    if (fetchErr) {
      console.error("[vehicle-costs-sync] Error fetching existing costs:", fetchErr);
      return { success: false, error: fetchErr.message };
    }

    const existingMap = new Map(existingCosts?.map((c) => [c.source_type, c]));

    for (const cost of costsToSync) {
      const existing = existingMap.get(cost.sourceType);

      if (cost.amount > 0) {
        if (existing) {
          const { error: updateErr } = await admin
            .from("vehicle_costs")
            .update({
              type: cost.type,
              amount: cost.amount,
              currency: cost.currency,
              date: baseDate,
              note: cost.note
            })
            .eq("id", existing.id)
            .eq("dealer_id", dealerId);

          if (updateErr) {
            console.error(`[vehicle-costs-sync] Error updating ${cost.sourceType}:`, updateErr);
            return { success: false, error: updateErr.message };
          }
        } else {
          const { error: insertErr } = await admin
            .from("vehicle_costs")
            .insert({
              dealer_id: dealerId,
              vehicle_id: vehicleId,
              source_type: cost.sourceType,
              source_id: vehicleId,
              type: cost.type,
              amount: cost.amount,
              currency: cost.currency,
              date: baseDate,
              note: cost.note
            });

          if (insertErr) {
            console.error(`[vehicle-costs-sync] Error inserting ${cost.sourceType}:`, insertErr);
            return { success: false, error: insertErr.message };
          }
        }
      } else if (existing) {
        // Si el monto pasó a ser 0 o nulo, removemos el registro automático anterior
        const { error: deleteErr } = await admin
          .from("vehicle_costs")
          .delete()
          .eq("id", existing.id)
          .eq("dealer_id", dealerId);
        if (deleteErr) {
          console.error(`[vehicle-costs-sync] Error deleting ${cost.sourceType}:`, deleteErr);
          return { success: false, error: deleteErr.message };
        }
      }
    }

    return { success: true };
  } catch (err: any) {
    console.error("[vehicle-costs-sync] Unexpected error syncing vehicle base costs:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Sincroniza el costo acumulado de una orden de taller en vehicle_costs.
 */
export async function syncRepairOrderCost(
  supabase: SupabaseClient<Database>,
  dealerId: string,
  repairOrderId: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: order, error: orderErr } = await supabase
      .from("repair_orders")
      .select("id, dealer_id, vehicle_id, ro_no, status, diagnosis, total, labor_cost, parts_cost, currency, entered_at")
      .eq("id", repairOrderId)
      .eq("dealer_id", dealerId)
      .maybeSingle();

    if (orderErr || !order) {
      return { success: false, error: orderErr?.message || "Orden de reparación no encontrada" };
    }

    // Si la orden fue cancelada, eliminamos el costo asociado
    if (order.status === "cancelled") {
      await admin
        .from("vehicle_costs")
        .delete()
        .eq("dealer_id", dealerId)
        .eq("source_type", "repair_order")
        .eq("source_id", repairOrderId);
      return { success: true };
    }

    // Calcular el total de la orden sumando items
    const { data: items } = await supabase
      .from("repair_order_items")
      .select("amount")
      .eq("repair_order_id", repairOrderId)
      .eq("dealer_id", dealerId);

    const itemsTotal = (items ?? []).reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const totalAmount = itemsTotal > 0 ? itemsTotal : Number(order.total) || (Number(order.labor_cost) + Number(order.parts_cost)) || 0;

    const baseDate = order.entered_at
      ? order.entered_at.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

    const { data: existing } = await admin
      .from("vehicle_costs")
      .select("id")
      .eq("dealer_id", dealerId)
      .eq("source_type", "repair_order")
      .eq("source_id", repairOrderId)
      .maybeSingle();

    if (totalAmount > 0) {
      const note = `Orden de taller #${order.ro_no}${order.diagnosis ? ": " + order.diagnosis : ""}`;
      const payload = {
        type: "Taller",
        amount: totalAmount,
        currency: (order.currency as Currency) || "DOP",
        date: baseDate,
        note
      };

      if (existing) {
        await admin
          .from("vehicle_costs")
          .update(payload)
          .eq("id", existing.id)
          .eq("dealer_id", dealerId);
      } else {
        await admin
          .from("vehicle_costs")
          .insert({
            dealer_id: dealerId,
            vehicle_id: order.vehicle_id,
            source_type: "repair_order",
            source_id: repairOrderId,
            ...payload
          });
      }
    } else if (existing) {
      await admin
        .from("vehicle_costs")
        .delete()
        .eq("id", existing.id)
        .eq("dealer_id", dealerId);
    }

    return { success: true };
  } catch (err: any) {
    console.error("[vehicle-costs-sync] Unexpected error syncing repair order cost:", err);
    return { success: false, error: err.message };
  }
}
