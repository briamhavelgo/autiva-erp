"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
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
  const { data, error } = await supabase
    .from("post_sale_claims")
    .insert({
      dealer_id: dealerId,
      customer_id: parsed.data.customer_id,
      vehicle_id: parsed.data.vehicle_id,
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
    meta: { customer_id: parsed.data.customer_id, category: parsed.data.category },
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
