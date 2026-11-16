"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";

const inputSchema = z.object({
  order_id: z.string().uuid(),
  vehicle_id: z.string().uuid(),
  owner_id: z.string().uuid(),
  document_id: z.string().uuid(),
  agreed_value: z.string().regex(/^(?:[1-9]\d{0,11}|0)(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  currency: z.enum(["DOP", "USD"]),
  // Fecha de recepción; se fija a mediodía de República Dominicana (UTC-4).
  received_at: z.string().date()
});

export const registerTradeInAction = withPermission("sales", async (formData) => {
  const parsed = inputSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Completa los datos válidos de la permuta." };
  const data = parsed.data;
  const receivedAt = new Date(`${data.received_at}T12:00:00-04:00`).toISOString();
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("register_sale_trade_in", {
    p_sale_order_id: data.order_id,
    p_vehicle_id: data.vehicle_id,
    p_owner_id: data.owner_id,
    p_document_id: data.document_id,
    p_agreed_value: Number(data.agreed_value),
    p_currency: data.currency,
    p_received_at: receivedAt
  });
  if (error) return { error: error.message };
  revalidatePath(`/sales/${data.order_id}`);
  return { success: "Permuta registrada" };
});
