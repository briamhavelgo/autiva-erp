"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

const openingBalanceSchema = z.object({
  period: z.string().regex(/^\d{4}(0[1-9]|1[0-2])$/),
  balance: z.coerce.number().finite().nonnegative().max(999_999_999_999.99)
});

export const saveIt1OpeningBalanceAction = withPermission("ncf.it1_opening", async (formData, dealerId, userId) => {
  const parsed = openingBalanceSchema.safeParse({
    period: formData.get("period"),
    balance: formData.get("balance")
  });
  if (!parsed.success) return { error: "Indica un saldo a favor válido para el período" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("tax_period_balances").upsert({
    dealer_id: dealerId,
    period: parsed.data.period,
    itbis_credit_balance: parsed.data.balance,
    updated_by: userId,
    updated_at: new Date().toISOString()
  }, { onConflict: "dealer_id,period" });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "tax_period_balance",
    entityId: parsed.data.period,
    meta: { period: parsed.data.period, itbis_credit_balance: parsed.data.balance },
    dealerId
  });
  revalidatePath("/impuestos/declaraciones");
  return { success: "Saldo a favor actualizado" };
});
