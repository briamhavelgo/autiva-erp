"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { financingInstitutionErrorMessage, financingInstitutionSchema } from "@/lib/financing-institutions";
import type { ActionResult } from "@/lib/use-toast-action";

// Agrega una financiera al catálogo desde el formulario de venta. Renombrarla, desactivarla o eliminarla sigue siendo
// de propietario y administración, en Configuración.
export const createFinancingInstitutionAction = withPermission("sales", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = financingInstitutionSchema.safeParse({ name: formData.get("name") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("dealer_financial_entities")
    .insert({ dealer_id: dealerId, kind: "financing", name: parsed.data.name })
    .select("id")
    .maybeSingle();
  if (error || !data) return { error: financingInstitutionErrorMessage(error, "No se pudo agregar la financiera") };

  await logAudit({
    action: "create",
    entity: "dealer_financial_entity",
    entityId: data.id,
    meta: { kind: "financing", name: parsed.data.name, from: "sale_form" },
    dealerId
  });
  revalidatePath("/sales/new");
  revalidatePath("/settings");
  return { success: "Financiera agregada al catálogo" };
});
