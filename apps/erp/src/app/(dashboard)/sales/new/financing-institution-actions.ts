"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import {
  financingInstitutionErrorMessage,
  findInstitutionByName,
  inactiveInstitutionMessage,
  parseFinancingInstitution,
  reactivateInstitutionErrorMessage,
  type FinancingInstitutionResult
} from "@/lib/financing-institutions";

type InstitutionAction = (prev: FinancingInstitutionResult, formData: FormData) => Promise<FinancingInstitutionResult>;

// Agrega una financiera al catálogo desde el formulario de venta. Renombrarla, desactivarla o eliminarla sigue siendo
// de propietario y administración, en Configuración.
export const createFinancingInstitutionAction = withPermission("sales.financing_entities", async (formData, dealerId): Promise<FinancingInstitutionResult> => {
  const parsed = parseFinancingInstitution({ name: formData.get("name") ?? "", rnc: formData.get("rnc") ?? "" });
  if (!parsed.ok) return { error: parsed.error };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("dealer_financial_entities")
    .insert({ dealer_id: dealerId, kind: "financing", name: parsed.data.name, rnc: parsed.data.rnc })
    .select("id, name")
    .maybeSingle();

  if (error?.code === "23505") {
    // El nombre ya está en el catálogo. Si la financiera está desactivada no sale en el selector de la venta, así que
    // «ya existe» a secas dejaba al usuario sin poder crearla ni elegirla: se avisa y se ofrece reactivarla.
    const { data: catalog } = await supabase
      .from("dealer_financial_entities")
      .select("id, name, is_active")
      .eq("dealer_id", dealerId)
      .eq("kind", "financing");
    const existing = findInstitutionByName(catalog ?? [], parsed.data.name);
    if (existing && !existing.is_active) {
      return { error: inactiveInstitutionMessage(existing.name), inactive: { id: existing.id, name: existing.name } };
    }
  }
  if (error || !data) return { error: financingInstitutionErrorMessage(error, "No se pudo agregar la financiera") };

  await logAudit({
    action: "create",
    entity: "dealer_financial_entity",
    entityId: data.id,
    meta: { kind: "financing", name: data.name, has_rnc: Boolean(parsed.data.rnc), from: "sale_form" },
    dealerId
  });
  revalidatePath("/sales/new");
  revalidatePath("/settings");
  return { success: "Financiera agregada al catálogo", institution: { id: data.id, name: data.name } };
}) as unknown as InstitutionAction;

// Reactiva una financiera desactivada del catálogo. El RPC solo cambia `is_active` y solo en el concesionario de quien
// llama; el nombre y el RNC siguen siendo de propietario y administración, en Configuración.
export const reactivateFinancingInstitutionAction = withPermission("sales.financing_entities", async (formData, dealerId): Promise<FinancingInstitutionResult> => {
  const id = z.string().uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "Financiera inválida" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("reactivate_financing_entity", { p_entity_id: id.data });
  if (error || !data) return { error: reactivateInstitutionErrorMessage(error, "No se pudo reactivar la financiera") };

  await logAudit({
    action: "update",
    entity: "dealer_financial_entity",
    entityId: data.id,
    meta: { is_active: true, name: data.name, from: "sale_form" },
    dealerId
  });
  revalidatePath("/sales/new");
  revalidatePath("/settings");
  return { success: "Financiera reactivada", institution: { id: data.id, name: data.name } };
}) as unknown as InstitutionAction;
