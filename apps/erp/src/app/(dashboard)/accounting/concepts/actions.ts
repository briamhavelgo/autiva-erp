"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { logAudit } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { withPermission } from "@/lib/server-action";

// Postgres acepta UUID sin versión/variante válida (p. ej. las cuentas del seed); z.string().uuid() las rechaza.
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const conceptSchema = z.object({
  name: z.string().trim().min(1, "El nombre es requerido").max(80, "El nombre no puede superar 80 caracteres"),
  scope: z.enum(["banco", "caja", "gasto"]),
  direction: z.enum(["entrada", "salida"]),
  accountId: z.string().regex(UUID_PATTERN, "Cuenta contable inválida").nullable(),
  isActive: z.boolean()
});

function parseConcept(formData: FormData, editing = false) {
  const rawAccount = String(formData.get("accountId") ?? "").trim();
  const parsed = conceptSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    scope: formData.get("scope"),
    direction: formData.get("direction"),
    accountId: !rawAccount || rawAccount === "__none" ? null : rawAccount,
    isActive: editing ? ["true", "on"].includes(String(formData.get("is_active") ?? "")) : true
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos inválidos" };
  return { data: parsed.data };
}

async function validateAccount(accountId: string | null, dealerId: string) {
  if (!accountId) return true;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("accounting_accounts")
    .select("id")
    .eq("id", accountId)
    .eq("dealer_id", dealerId)
    .eq("is_active", true)
    .eq("is_postable", true)
    .maybeSingle();
  return !error && Boolean(data);
}

function revalidateCatalog() {
  revalidatePath("/accounting/concepts");
  revalidatePath("/accounting");
}

export const createTransactionConceptAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const parsed = parseConcept(formData);
  if (!parsed.data) return { error: parsed.error };
  if (!(await validateAccount(parsed.data.accountId, dealerId))) return { error: "Selecciona una cuenta activa e imputable de este concesionario" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transaction_concepts")
    .insert({
      dealer_id: dealerId,
      name: parsed.data.name,
      scope: parsed.data.scope,
      direction: parsed.data.direction,
      account_id: parsed.data.accountId,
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

export const updateTransactionConceptAction = withPermission("finance", async (formData: FormData, dealerId: string) => {
  const conceptId = String(formData.get("concept_id") ?? "").trim();
  if (!UUID_PATTERN.test(conceptId)) return { error: "Concepto inválido" };
  const parsed = parseConcept(formData, true);
  if (!parsed.data) return { error: parsed.error };
  if (!(await validateAccount(parsed.data.accountId, dealerId))) return { error: "Selecciona una cuenta activa e imputable de este concesionario" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("transaction_concepts")
    .update({
      name: parsed.data.name,
      scope: parsed.data.scope,
      direction: parsed.data.direction,
      account_id: parsed.data.accountId,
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
