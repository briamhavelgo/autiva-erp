"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@eltanque/database";
import { currentDealerId, logAudit } from "@eltanque/auth";
import type { LeadStage } from "@eltanque/database";

export interface ActionResult {
  error?: string;
  success?: string;
}

const leadSchema = z.object({
  name: z.string().min(2, "Nombre requerido"),
  phone: z.string().optional(),
  email: z.string().email("Email inválido").or(z.literal("")).optional(),
  source: z.string().optional(),
  interest_make: z.string().optional(),
  interest_model: z.string().optional(),
  budget: z.coerce.number().positive().optional().or(z.literal("")),
  amount: z.coerce.number().positive().optional().or(z.literal(""))
});

const LEAD_STAGES: LeadStage[] = ["new", "contacted", "qualified", "proposal", "negotiation", "won", "lost"];

function toNull(v: string | undefined): string | null {
  return v && v.trim() ? v.trim() : null;
}

function toNum(v: string | number | undefined | null): number | null {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function createLeadAction(_prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const parsed = leadSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone"),
    email: formData.get("email"),
    source: formData.get("source"),
    interest_make: formData.get("interest_make"),
    interest_model: formData.get("interest_model"),
    budget: formData.get("budget"),
    amount: formData.get("amount")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("leads")
    .insert({
      dealer_id: dealerId,
      name: d.name,
      phone: toNull(d.phone),
      email: toNull(d.email),
      source: d.source && d.source.trim() ? d.source.trim() : "walkin",
      interest_make: toNull(d.interest_make),
      interest_model: toNull(d.interest_model),
      budget: toNum(d.budget),
      amount: toNum(d.amount)
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  await logAudit({ action: "create", entity: "lead", entityId: data.id, dealerId });
  revalidatePath("/leads");
  redirect("/leads");
}

export async function moveLeadStageAction(leadId: string, stage: LeadStage): Promise<{ error?: string }> {
  if (!LEAD_STAGES.includes(stage)) return { error: "Etapa inválida" };
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supabase = await createSupabaseServerClient();
  const patch: { stage: LeadStage; won_at?: string | null } = { stage };
  if (stage === "won") patch.won_at = new Date().toISOString();
  if (stage !== "won") patch.won_at = null;

  const { error } = await supabase.from("leads").update(patch).eq("id", leadId);
  if (error) return { error: error.message };
  revalidatePath("/leads");
  return {};
}

export async function deleteLeadAction(leadId: string): Promise<{ error?: string }> {
  const dealerId = await currentDealerId();
  if (!dealerId) return { error: "Sin concesionario" };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("leads").delete().eq("id", leadId);
  if (error) return { error: error.message };
  await logAudit({ action: "delete", entity: "lead", entityId: leadId, dealerId });
  revalidatePath("/leads");
  return {};
}
