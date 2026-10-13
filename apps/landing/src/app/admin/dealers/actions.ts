"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";

export interface AdminActionResult {
  error?: string;
  success?: string;
}

const dealerIdSchema = z.string().regex(/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i, "Dealer inválido");

const updateSchema = z.object({
  dealer_id: dealerIdSchema,
  plan: z.enum(["starter", "pro"]).optional(),
  status: z.enum(["trial", "active", "suspended"]).optional(),
  name: z.string().min(3, "Nombre del concesionario requerido").optional()
});

export async function updateDealerAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const parsed = updateSchema.safeParse({
    dealer_id: formData.get("dealer_id"),
    plan: formData.get("plan") || undefined,
    status: formData.get("status") || undefined,
    name: formData.get("name") || undefined
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("admin_update_dealer", {
    p_dealer_id: parsed.data.dealer_id,
    p_plan: parsed.data.plan,
    p_status: parsed.data.status,
    p_name: parsed.data.name
  });
  if (error) return { error: error.message };

  revalidatePath("/admin");
  revalidatePath("/admin/dealers");
  revalidatePath(`/admin/dealers/${parsed.data.dealer_id}`);
  return { success: "Concesionario actualizado" };
}

export async function reloadIaCreditsAction(_prev: AdminActionResult, formData: FormData): Promise<AdminActionResult> {
  const dealerId = String(formData.get("dealer_id") ?? "");
  const amount = Number(formData.get("amount") || 500);
  if (!dealerId) return { error: "Dealer inválido" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("audit_logs").insert({
    dealer_id: dealerId,
    action: "reload_ia_credits",
    entity: "dealer",
    entity_id: dealerId,
    meta: { credits_added: amount }
  });

  if (error) return { error: error.message };
  revalidatePath("/admin/subscriptions");
  revalidatePath("/admin/dealers");
  return { success: `Se recargaron +${amount} Créditos de IA al concesionario` };
}
