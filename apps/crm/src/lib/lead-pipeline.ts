import { z } from "zod";

export type LeadStageCategory = "open" | "won" | "lost";

export interface LeadStageConfig {
  stage_key: string;
  label: string;
  category: LeadStageCategory;
  sort_order: number;
  is_default: boolean;
}

export const DEFAULT_LEAD_STAGES: readonly LeadStageConfig[] = [
  { stage_key: "new", label: "Nuevo", category: "open", sort_order: 10, is_default: true },
  { stage_key: "contacted", label: "Contactado", category: "open", sort_order: 20, is_default: true },
  { stage_key: "qualified", label: "Calificado", category: "open", sort_order: 30, is_default: true },
  { stage_key: "proposal", label: "Propuesta", category: "open", sort_order: 40, is_default: true },
  { stage_key: "negotiation", label: "Negociación", category: "open", sort_order: 50, is_default: true },
  { stage_key: "won", label: "Ganado", category: "won", sort_order: 60, is_default: true },
  { stage_key: "lost", label: "Perdido", category: "lost", sort_order: 70, is_default: true }
];

export const LEAD_SOURCE_OPTIONS = [
  ["walkin", "Paseo / Visita"],
  ["web", "Sitio web"],
  ["referral", "Referido"],
  ["social", "Redes sociales"],
  ["call", "Llamada"],
  ["facebook", "Facebook"],
  ["instagram", "Instagram"],
  ["google", "Google"],
  ["whatsapp", "WhatsApp"]
] as const;

export const LEAD_STAGE_CATEGORIES = [
  ["open", "En proceso"],
  ["won", "Ganado"],
  ["lost", "Perdido"]
] as const;

export const leadStageCategorySchema = z.enum(["open", "won", "lost"]);
export const leadStageKeySchema = z.string().regex(/^[a-z][a-z0-9_-]{0,49}$/, "Etapa inválida");
export const leadStageLabelSchema = z.string().trim().min(2, "El nombre debe tener al menos 2 caracteres").max(60, "El nombre no puede superar 60 caracteres");
export const leadStagePositionSchema = z.coerce.number().int("El orden debe ser un número entero").min(0).max(10000);
export const leadLossReasonSchema = z.string().trim().min(3, "Indica un motivo de pérdida").max(500, "El motivo no puede superar 500 caracteres");

export function canManageLeadPipeline(role: string | null | undefined): boolean {
  return role === "owner" || role === "admin" || role === "manager";
}

export function uniqueLeadStageKey(label: string, existingKeys: string[]): string {
  const slug = label.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50).replace(/-+$/g, "");
  const base = /^[a-z]/.test(slug) ? slug : `etapa-${slug || "nueva"}`;
  const keys = new Set(existingKeys);
  let suffix = 1;
  let key = base;
  while (keys.has(key)) {
    suffix += 1;
    const ending = `-${suffix}`;
    key = `${base.slice(0, 50 - ending.length).replace(/-+$/g, "")}${ending}`;
  }
  return key;
}

export function buildLeadStageUpdate(input: {
  stageKey: string;
  category: LeadStageCategory;
  currentCategory: LeadStageCategory;
  wonAt: string | null;
  lostReason: string | null;
  lossReason: string;
  now: string;
}): { error: string } | { patch: { stage: string; won_at: string | null; lost_reason: string | null } } {
  if (input.category === "lost") {
    const suppliedReason = input.lossReason.trim();
    if (suppliedReason && !leadLossReasonSchema.safeParse(suppliedReason).success) {
      return { error: "El motivo de pérdida debe tener entre 3 y 500 caracteres." };
    }
    const reason = suppliedReason || (input.currentCategory === "lost" ? input.lostReason : null);
    if (!reason) return { error: "Indica un motivo de pérdida." };
    return { patch: { stage: input.stageKey, won_at: null, lost_reason: reason } };
  }

  return {
    patch: {
      stage: input.stageKey,
      won_at: input.category === "won" ? (input.currentCategory === "won" ? input.wonAt ?? input.now : input.now) : null,
      lost_reason: null
    }
  };
}
