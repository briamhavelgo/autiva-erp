"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";

const FRAMEWORKS = ["niif_pymes", "niif_completas", "base_fiscal_local", "custom"] as const;
const EDIT_ROLES = ["owner", "admin"] as const;
const APPROVE_ROLES = ["owner", "admin"] as const;

const profileSchema = z.object({
  legal_name: z.string().trim().min(2).max(200),
  document_type: z.enum(["rnc", "cedula"]),
  document_number: z.string().transform((value) => value.replace(/\D/g, "")).pipe(z.string().regex(/^\d{9,11}$/)),
  framework_code: z.enum(FRAMEWORKS),
  framework_name: z.string().trim().min(2).max(120),
  framework_reference: z.string().trim().max(200).optional(),
  framework_version: z.string().trim().max(60).optional(),
  base_currency: z.literal("DOP"),
  presentation_currency: z.enum(["DOP", "USD"]),
  fiscal_year_start_month: z.coerce.number().int().min(1).max(12)
});

const activationSchema = z.object({
  profile_id: z.string().uuid(),
  approver_name: z.string().trim().min(2).max(160),
  approver_function: z.string().trim().min(2).max(120),
  evidence_reference: z.string().trim().min(3).max(500),
  effective_from: z.string().date()
});

async function actorRole(userId: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient()
    .from("profiles")
    .select("role, is_active")
    .eq("id", userId)
    .maybeSingle();
  return data?.is_active ? data.role : null;
}

export const saveAccountingProfileAction = withPermission("accounting.profile", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Completa la configuración contable." };
  const role = await actorRole(userId);
  if (!role || !(EDIT_ROLES as readonly string[]).includes(role)) {
    return { error: "Solo owner o admin pueden configurar la contabilidad del dealer." };
  }

  const admin = createSupabaseAdminClient();
  const { data: latest, error: latestError } = await admin
    .from("dealer_accounting_profiles")
    .select("id, version, status")
    .eq("dealer_id", dealerId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) return { error: latestError.message };

  const values = {
    ...parsed.data,
    framework_reference: parsed.data.framework_reference || null,
    framework_version: parsed.data.framework_version || null,
    country_code: "DO",
    created_by: userId
  };

  if (latest?.status === "draft") {
    const { error } = await admin
      .from("dealer_accounting_profiles")
      .update(values)
      .eq("id", latest.id)
      .eq("dealer_id", dealerId);
    if (error) return { error: error.message };
    await logAudit({ action: "update", entity: "dealer_accounting_profile", entityId: latest.id, meta: { version: latest.version }, dealerId });
  } else {
    const { data, error } = await admin
      .from("dealer_accounting_profiles")
      .insert({ ...values, dealer_id: dealerId, version: (latest?.version ?? 0) + 1, status: "draft" })
      .select("id, version")
      .single();
    if (error) return { error: error.message };
    await logAudit({ action: "create", entity: "dealer_accounting_profile", entityId: data.id, meta: { version: data.version }, dealerId });
  }

  revalidatePath("/accounting/settings");
  revalidatePath("/accounting");
  return { success: "Configuración contable guardada como borrador. Falta activarla." };
});

export const activateAccountingProfileAction = withPermission("accounting.profile", async (formData: FormData, _dealerId: string) => {
  const parsed = activationSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Completa la aprobación." };
  if (parsed.data.effective_from > new Date().toISOString().slice(0, 10)) {
    return { error: "La vigencia no puede ser futura; activa el perfil con fecha de hoy o anterior." };
  }
  const supabase = await createSupabaseServerClient();
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return { error: "Sin sesión" };
  const role = await actorRole(user.user.id);
  if (!role || !(APPROVE_ROLES as readonly string[]).includes(role)) {
    return { error: "Solo owner o admin pueden aprobar la configuración contable." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.rpc("activate_dealer_accounting_profile", {
    p_profile_id: parsed.data.profile_id,
    p_actor_id: user.user.id,
    p_approver_name: parsed.data.approver_name,
    p_approver_function: parsed.data.approver_function,
    p_evidence_reference: parsed.data.evidence_reference,
    p_effective_from: parsed.data.effective_from
  });
  if (error) return { error: error.message };

  revalidatePath("/accounting/settings");
  revalidatePath("/accounting");
  return { success: "Perfil contable activo. La contabilidad del dealer queda habilitada." };
});

export const saveYearCloseResultAccountAction = withPermission("accounting.year_close", async (formData: FormData, dealerId: string, userId: string) => {
  const accountValue = String(formData.get("account_id") ?? "unset");
  const accountId = accountValue === "unset" ? null : z.string().uuid().safeParse(accountValue);
  if (accountId && !accountId.success) return { error: "Cuenta de resultado inválida." };

  const { data: actor } = await createSupabaseAdminClient()
    .from("profiles")
    .select("dealer_id, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (actor?.is_active !== true || actor.dealer_id !== dealerId) {
    return { error: "Tu usuario no está activo en este concesionario." };
  }

  const { error } = await createSupabaseAdminClient().rpc("set_dealer_year_close_result_account", {
    p_dealer_id: dealerId,
    p_account_id: accountId?.data ?? null
  });
  if (error) return { error: error.message };
  revalidatePath("/accounting/settings");
  revalidatePath("/accounting/periods");
  return { success: "Cuenta operativa del cierre anual guardada." };
});
