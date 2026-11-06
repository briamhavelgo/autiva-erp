"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { resolveClaimVehicle, type ClaimOrderLink } from "@/lib/claims";
import type { ActionResult } from "@/lib/use-toast-action";

const claimCategorySchema = z.enum(["warranty", "service", "documentation", "other"]);
const claimStatusSchema = z.enum(["open", "in_review", "approved", "rejected", "closed"]);

const createClaimSchema = z.object({
  customer_id: z.string().uuid("Selecciona un cliente"),
  vehicle_id: z.string().uuid().nullable(),
  sale_order_id: z.string().uuid().nullable(),
  claim_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  category: claimCategorySchema,
  description: z.string().trim().min(3, "Describe la reclamación").max(2000)
});

const updateClaimSchema = z.object({
  claim_id: z.string().uuid("Reclamación inválida"),
  status: claimStatusSchema,
  resolution: z.string().trim().max(2000).optional()
});

function formText(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function optionalUuid(value: string): string | null {
  return value && value !== "none" ? value : null;
}

function validDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const createClaimAction = withPermission("claims", async (formData, dealerId, userId): Promise<ActionResult> => {
  const parsed = createClaimSchema.safeParse({
    customer_id: formText(formData, "customer_id"),
    vehicle_id: optionalUuid(formText(formData, "vehicle_id")),
    sale_order_id: optionalUuid(formText(formData, "sale_order_id")),
    claim_date: formText(formData, "claim_date"),
    category: formText(formData, "category"),
    description: formText(formData, "description")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  if (!validDate(parsed.data.claim_date)) return { error: "La fecha de la reclamación no es válida" };

  const supabase = await createSupabaseServerClient();

  const { data: customer } = await supabase
    .from("customers")
    .select("id")
    .eq("id", parsed.data.customer_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!customer) return { error: "El cliente no existe en este concesionario" };

  let order: ClaimOrderLink | null = null;
  let customerOrderRows: { vehicle_id: string | null }[] = [];
  if (parsed.data.sale_order_id) {
    const { data: orderRow, error: orderError } = await supabase
      .from("sale_orders")
      .select("customer_id, vehicle_id")
      .eq("id", parsed.data.sale_order_id)
      .eq("dealer_id", dealerId)
      .maybeSingle();
    if (orderError) return { error: "No se pudo validar la orden de venta" };
    order = orderRow;
  }

  const { data: customerOrders, error: ordersError } = await supabase
    .from("sale_orders")
    .select("vehicle_id")
    .eq("customer_id", parsed.data.customer_id)
    .eq("dealer_id", dealerId)
    .not("vehicle_id", "is", null);
  if (ordersError) return { error: "No se pudieron validar los vehículos del cliente" };
  customerOrderRows = customerOrders ?? [];

  if (customerOrderRows.length === 0 || (parsed.data.sale_order_id && !order)) {
    const { data: claimOrders, error: claimOrdersError } = await supabase.rpc("get_service_claim_orders", {
      p_customer_id: parsed.data.customer_id,
      p_claim_order_ids: null
    });
    if (claimOrdersError) return { error: "No se pudieron validar las órdenes del cliente" };
    if (!order && parsed.data.sale_order_id) {
      order = claimOrders?.find((row) => row.id === parsed.data.sale_order_id) ?? null;
    }
    if (customerOrderRows.length === 0) customerOrderRows = claimOrders ?? [];
  }

  if (parsed.data.sale_order_id && !order) return { error: "La orden de venta no existe en este concesionario" };

  const resolution = resolveClaimVehicle({
    customerId: parsed.data.customer_id,
    vehicleId: parsed.data.vehicle_id,
    order,
    customerVehicleIds: customerOrderRows
      .map((row) => row.vehicle_id)
      .filter((id): id is string => Boolean(id))
  });
  if ("error" in resolution) return { error: resolution.error };

  const { data, error } = await supabase
    .from("post_sale_claims")
    .insert({
      dealer_id: dealerId,
      customer_id: parsed.data.customer_id,
      vehicle_id: resolution.vehicleId,
      sale_order_id: parsed.data.sale_order_id,
      claim_date: parsed.data.claim_date,
      category: parsed.data.category,
      description: parsed.data.description,
      created_by: userId
    })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo crear la reclamación" };

  await logAudit({
    action: "create",
    entity: "post_sale_claim",
    entityId: data.id,
    meta: {
      customer_id: parsed.data.customer_id,
      category: parsed.data.category,
      sale_order_id: parsed.data.sale_order_id,
      vehicle_id: resolution.vehicleId
    },
    dealerId
  });
  revalidatePath("/claims");
  revalidatePath(`/customers/${parsed.data.customer_id}`);
  redirect("/claims");
});

export const updateClaimStatusAction = withPermission("claims", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = updateClaimSchema.safeParse({
    claim_id: formText(formData, "claim_id"),
    status: formText(formData, "status"),
    resolution: formText(formData, "resolution")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: existing, error: readError } = await supabase
    .from("post_sale_claims")
    .select("id, customer_id")
    .eq("id", parsed.data.claim_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (readError) return { error: "No se pudo leer la reclamación" };
  if (!existing) return { error: "No se encontró la reclamación" };

  const { data, error } = await supabase
    .from("post_sale_claims")
    .update({
      status: parsed.data.status,
      resolution: parsed.data.resolution || null,
      closed_at: parsed.data.status === "closed" ? new Date().toISOString() : null
    })
    .eq("id", parsed.data.claim_id)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: error?.message ?? "No se pudo actualizar la reclamación" };

  await logAudit({
    action: "update",
    entity: "post_sale_claim",
    entityId: parsed.data.claim_id,
    meta: { status: parsed.data.status, customer_id: existing.customer_id },
    dealerId
  });
  revalidatePath("/claims");
  revalidatePath(`/customers/${existing.customer_id}`);
  redirect("/claims");
});
