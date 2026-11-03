import { z } from "zod";

const CRM_ROLES = ["owner", "admin", "manager", "sales"];

const optionalPositiveNumber = z.preprocess(
  (value) => value === "" ? undefined : value,
  z.coerce.number().positive("El monto debe ser mayor que cero").optional()
);

export const leadFormSchema = z.object({
  name: z.string().trim().min(2, "Nombre requerido"),
  phone: z.string().trim().max(40).optional(),
  email: z.preprocess(
    (value) => typeof value === "string" ? value.trim().toLowerCase() : value,
    z.union([z.string().email("Email inválido"), z.literal("")]).optional()
  ),
  source: z.enum(["walkin", "web", "referral", "social", "call", "facebook", "instagram", "google", "whatsapp"]).default("walkin"),
  interest_make: z.string().trim().optional(),
  interest_model: z.string().trim().optional(),
  budget: optionalPositiveNumber,
  budget_currency: z.enum(["DOP", "USD"]).default("DOP"),
  amount: optionalPositiveNumber,
  amount_currency: z.enum(["DOP", "USD"]).default("DOP"),
  assigned_to: z.union([z.string().uuid(), z.literal("")]).optional()
});

export const leadNoteSchema = z.string().trim().min(1, "Escribe una nota").max(2000, "La nota no puede superar 2,000 caracteres");

export function normalizeLeadContact(phone?: string | null, email?: string | null) {
  return {
    phone: phone?.replace(/\D/g, "") || null,
    email: email?.trim().toLowerCase() || null
  };
}

export function isLeadAssignee(
  profile: { dealer_id: string | null; role: string; is_active: boolean },
  dealerId: string
): boolean {
  return profile.dealer_id === dealerId && profile.is_active && CRM_ROLES.includes(profile.role);
}

export interface LeadContactCandidate {
  id: string;
  name: string;
  phone_normalized: string | null;
  email_normalized: string | null;
}

export function findDuplicateLeadContacts<T extends LeadContactCandidate>(
  candidates: readonly T[],
  contact: { phone: string | null; email: string | null },
  excludeId?: string
): T[] {
  if (!contact.phone && !contact.email) return [];

  const matches = new Map<string, T>();
  for (const candidate of candidates) {
    if (candidate.id === excludeId) continue;
    if (
      (contact.phone !== null && candidate.phone_normalized === contact.phone) ||
      (contact.email !== null && candidate.email_normalized === contact.email)
    ) matches.set(candidate.id, candidate);
  }
  return [...matches.values()];
}
