"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { followupAttemptSchema } from "@/lib/post-sale-followups";
import type { ActionResult } from "@/lib/use-toast-action";

function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value : "";
}

export const recordFollowupAttemptAction = withPermission("claims.followup", async (formData, dealerId): Promise<ActionResult> => {
  const parsed = followupAttemptSchema.safeParse({
    followup_id: field(formData, "followup_id"),
    outcome: field(formData, "outcome"),
    notes: field(formData, "notes"),
    experience_comment: field(formData, "experience_comment"),
    had_mechanical_failure: field(formData, "had_mechanical_failure"),
    failure_details: field(formData, "failure_details"),
    failure_reported: field(formData, "failure_reported"),
    response_time_ok: field(formData, "response_time_ok"),
    suggestions: field(formData, "suggestions")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const supabase = await createSupabaseServerClient();
  const { data: status, error } = await supabase.rpc("record_followup_attempt", {
    p_followup_id: parsed.data.followup_id,
    p_outcome: parsed.data.outcome,
    p_notes: parsed.data.notes,
    p_survey: parsed.data.survey
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "post_sale_followup",
    entityId: parsed.data.followup_id,
    meta: { outcome: parsed.data.outcome, status },
    dealerId
  });
  revalidatePath("/claims/followups");
  if (status === "completed") return { success: "Encuesta registrada; el seguimiento quedó completado" };
  if (status === "unreachable") return { success: "Sin respuesta por tercera vez: el seguimiento queda como sin contacto" };
  return { success: "Intento registrado; quedan reintentos" };
});
