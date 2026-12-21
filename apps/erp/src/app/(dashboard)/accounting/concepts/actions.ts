"use server";

import { z } from "zod";
import { getPermissions } from "@/lib/user-permissions";
import { revalidatePath } from "next/cache";
import { logAudit, requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";
import type { ActionResult } from "@/lib/use-toast-action";
import { SUGGESTED_TRANSACTION_CONCEPTS } from "./suggested-concepts";

// Postgres acepta UUID sin versión/variante válida (p. ej. las cuentas del seed); z.string().uuid() las rechaza.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const conceptSchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(80, "El nombre no puede superar 80 caracteres"),
  scope: z.enum(["banco", "caja", "gasto"]),
  direction: z.enum(["entrada", "salida"]),
  isActive: z.boolean()
});

function parseConcept(formData: FormData, editing = false) {
  const parsed = conceptSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    scope: formData.get("scope"),
    direction: formData.get("direction"),
    isActive: editing ? ["true", "on"].includes(String(formData.get("is_active") ?? "")) : true
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  return { data: parsed.data };
}

function revalidateCatalog() {
  revalidatePath("/accounting/concepts");
  revalidatePath("/accounting");
  revalidatePath("/finance");
}

export const createTransactionConceptAction = withPermission("finance.transactions", async (formData: FormData, dealerId: string) => {
  const parsed = parseConcept(formData);
  if (!parsed.data) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transaction_concepts")
    .insert({
      dealer_id: dealerId,
      name: parsed.data.name,
      scope: parsed.data.scope,
      direction: parsed.data.direction,
      is_active: true
    })
    .select("id, name")
    .single();
  if (error) {
    if (error.code === "23505") return { error: "Ya existe un concepto con ese nombre", field: "name" as const };
    return { error: error.message };
  }

  await logAudit({ action: "create", entity: "transaction_concept", entityId: data.id, dealerId });
  revalidateCatalog();
  return { success: "Concepto creado", concept: { id: data.id, name: data.name } };
});

export const updateTransactionConceptAction = withPermission("finance.transactions", async (formData: FormData, dealerId: string) => {
  const conceptId = String(formData.get("concept_id") ?? "").trim();
  if (!UUID_PATTERN.test(conceptId)) return { error: "Concepto inválido" };
  const parsed = parseConcept(formData, true);
  if (!parsed.data) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transaction_concepts")
    .update({
      name: parsed.data.name,
      scope: parsed.data.scope,
      direction: parsed.data.direction,
      is_active: parsed.data.isActive
    })
    .eq("id", conceptId)
    .eq("dealer_id", dealerId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (error.code === "23505") return { error: "Ya existe un concepto con ese nombre", field: "name" as const };
    return { error: error.message };
  }
  if (!data) return { error: "El concepto no existe para este concesionario" };

  await logAudit({ action: "update", entity: "transaction_concept", entityId: conceptId, meta: { is_active: parsed.data.isActive }, dealerId });
  revalidateCatalog();
  return { success: parsed.data.isActive ? "Concepto actualizado" : "Concepto desactivado" };
});

export const activateSuggestedConceptsAction = withPermission("finance.transactions", async (_formData: FormData, dealerId: string): Promise<ActionResult> => {
  const supabase = await createSupabaseServerClient();
  const { data: existing, error: existingError } = await supabase
    .from("transaction_concepts")
    .select("name")
    .eq("dealer_id", dealerId);
  if (existingError) return { error: existingError.message };

  const existingNames = new Set((existing ?? []).map((row) => row.name.trim().toLowerCase()));
  const missing = SUGGESTED_TRANSACTION_CONCEPTS.filter(
    (item) => !existingNames.has(item.name.trim().toLowerCase())
  );

  if (missing.length === 0) {
    return { success: "Todos los conceptos sugeridos ya existen en el catálogo." };
  }

  const { data: created, error } = await supabase
    .from("transaction_concepts")
    .insert(
      missing.map((item) => ({
        dealer_id: dealerId,
        name: item.name,
        scope: item.scope,
        direction: item.direction,
        is_active: true
      }))
    )
    .select("id");
  if (error) return { error: error.message };

  await logAudit({
    action: "create",
    entity: "transaction_concept",
    entityId: created?.[0]?.id ?? dealerId,
    meta: { suggested_count: created?.length ?? missing.length },
    dealerId
  });
  revalidateCatalog();
  return {
    success: `Se cargaron ${created?.length ?? missing.length} conceptos sugeridos sin cuenta; propón y aprueba su cuenta antes de contabilizar.`
  };
});

export const proposeTransactionConceptAccountAction = withPermission(
  "finance.transactions",
  async (formData: FormData, dealerId: string): Promise<ActionResult> => {
    const conceptId = String(formData.get("concept_id") ?? "").trim();
    const accountId = String(formData.get("account_id") ?? "").trim();
    if (!UUID_PATTERN.test(conceptId)) return { error: "Concepto inválido" };
    if (!UUID_PATTERN.test(accountId)) return { error: "Selecciona una cuenta contable válida" };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.rpc("propose_transaction_concept_account", {
      p_concept_id: conceptId,
      p_account_id: accountId
    });
    if (error) {
      if (error.code === "23505") return { error: "Ya existe una propuesta pendiente para este concepto" };
      return { error: error.message };
    }

    await logAudit({
      action: "create",
      entity: "transaction_concept_proposal",
      entityId: typeof data === "string" ? data : conceptId,
      meta: { concept_id: conceptId, account_id: accountId },
      dealerId
    });
    revalidateCatalog();
    return { success: "Propuesta enviada al contador designado" };
  }
);

export async function decideTransactionConceptAccountAction(
  _previous: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view") || !session.profile.dealer_id) {
    return { error: "Acceso denegado. No tienes permisos para este módulo." };
  }

  const proposalId = String(formData.get("proposal_id") ?? "").trim();
  const decision = String(formData.get("decision") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 500) || null;
  if (!UUID_PATTERN.test(proposalId)) return { error: "Propuesta inválida" };
  if (decision !== "approved" && decision !== "rejected") return { error: "Decisión inválida" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("decide_transaction_concept_account", {
    p_proposal_id: proposalId,
    p_decision: decision,
    p_reason: reason
  });
  if (error) return { error: error.message };

  await logAudit({
    action: "update",
    entity: "transaction_concept_proposal",
    entityId: proposalId,
    meta: { decision, reason },
    dealerId: session.profile.dealer_id
  });
  revalidateCatalog();
  return { success: decision === "approved" ? "Propuesta aprobada" : "Propuesta rechazada" };
}

export const designateConceptApproverAction = withPermission(
  "users.manage",
  async (formData: FormData, dealerId: string, userId: string): Promise<ActionResult> => {
    const profileId = String(formData.get("profile_id") ?? "").trim();
    if (!UUID_PATTERN.test(profileId)) return { error: "Usuario inválido" };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("transaction_concept_approvers")
      .upsert(
        {
          dealer_id: dealerId,
          profile_id: profileId,
          designated_by: userId,
          designated_at: new Date().toISOString(),
          is_active: true
        },
        { onConflict: "dealer_id,profile_id" }
      )
      .select("id")
      .single();
    if (error) return { error: error.message };

    await logAudit({
      action: "create",
      entity: "concept_approver",
      entityId: data?.id ?? profileId,
      meta: { profile_id: profileId },
      dealerId
    });
    revalidateCatalog();
    return { success: "Contador designado" };
  }
);

export const revokeConceptApproverAction = withPermission(
  "users.manage",
  async (formData: FormData, dealerId: string): Promise<ActionResult> => {
    const profileId = String(formData.get("profile_id") ?? "").trim();
    if (!UUID_PATTERN.test(profileId)) return { error: "Usuario inválido" };

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("transaction_concept_approvers")
      .update({ is_active: false })
      .eq("dealer_id", dealerId)
      .eq("profile_id", profileId)
      .select("id")
      .maybeSingle();
    if (error) return { error: error.message };
    if (!data) return { error: "Designación no encontrada" };

    await logAudit({
      action: "update",
      entity: "concept_approver",
      entityId: data.id,
      meta: { profile_id: profileId, is_active: false },
      dealerId
    });
    revalidateCatalog();
    return { success: "Designación revocada" };
  }
);
