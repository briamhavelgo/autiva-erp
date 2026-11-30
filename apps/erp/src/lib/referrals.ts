import { z } from "zod";
import type { BadgeVariant } from "@/lib/format";

// Referidos: quién refiere y a quién, con seguimiento y relación con la reserva o la venta. Las reglas las impone la
// base (`20261127110000_referrals.sql`); aquí viven las etiquetas y la validación de formularios.

export const REFERRAL_STATUSES = [
  { value: "new", label: "Nuevo", variant: "info" },
  { value: "contacted", label: "En seguimiento", variant: "warning" },
  { value: "reserved", label: "Con reserva", variant: "brand" },
  { value: "sold", label: "Con venta", variant: "success" },
  { value: "discarded", label: "Descartado", variant: "outline" }
] as const;

export type ReferralStatus = (typeof REFERRAL_STATUSES)[number]["value"];

export const REFERRAL_STATUS_VALUES = REFERRAL_STATUSES.map((status) => status.value) as [ReferralStatus, ...ReferralStatus[]];
export const REFERRAL_STATUS_LABELS: Record<string, string> = Object.fromEntries(
  REFERRAL_STATUSES.map((status) => [status.value, status.label])
);
export const REFERRAL_STATUS_VARIANTS: Record<string, BadgeVariant> = Object.fromEntries(
  REFERRAL_STATUSES.map((status) => [status.value, status.variant])
) as Record<string, BadgeVariant>;

/** Estados que elige el usuario. "Con reserva" y "Con venta" los fija la base al vincular la operación. */
export const REFERRAL_MANUAL_STATUSES = ["new", "contacted", "discarded"] as const;
export type ReferralManualStatus = (typeof REFERRAL_MANUAL_STATUSES)[number];

export const REFERRER_KINDS = [
  { value: "customer", label: "Cliente" },
  { value: "allied_dealer", label: "Dealer aliado" },
  { value: "other", label: "Otra persona" }
] as const;
export type ReferrerKind = (typeof REFERRER_KINDS)[number]["value"];
export const REFERRER_KIND_LABELS: Record<string, string> = Object.fromEntries(REFERRER_KINDS.map((kind) => [kind.value, kind.label]));

export const REFERRED_KINDS = [
  { value: "person", label: "Persona" },
  { value: "dealer", label: "Dealer" }
] as const;
export type ReferredKind = (typeof REFERRED_KINDS)[number]["value"];
export const REFERRED_KIND_LABELS: Record<string, string> = Object.fromEntries(REFERRED_KINDS.map((kind) => [kind.value, kind.label]));

/** Roles que pueden ser responsables de un referido; replica `enforce_referral`. */
export const REFERRAL_RESPONSIBLE_ROLES = ["owner", "admin", "manager", "sales"] as const;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function optionalText(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .transform((value) => (value === "" ? null : value));
}

const optionalUuid = (message: string) => z.string().uuid(message).nullable();

export const referralSchema = z
  .object({
    referral_date: z.string().refine(isRealDate, "Indica una fecha válida"),
    referrer_kind: z.enum(["customer", "allied_dealer", "other"], "Indica quién refiere"),
    referrer_customer_id: optionalUuid("Cliente inválido"),
    referrer_allied_dealer_id: optionalUuid("Dealer aliado inválido"),
    referrer_name: optionalText(160, "El nombre de quien refiere no puede superar 160 caracteres"),
    referrer_phone: optionalText(40, "El teléfono no puede superar 40 caracteres"),
    referred_kind: z.enum(["person", "dealer"], "Indica si el referido es una persona o un dealer"),
    referred_name: z.string().trim().min(2, "Escribe el nombre del referido").max(160, "El nombre del referido no puede superar 160 caracteres"),
    referred_phone: optionalText(40, "El teléfono no puede superar 40 caracteres"),
    referred_customer_id: optionalUuid("Cliente inválido"),
    referred_allied_dealer_id: optionalUuid("Dealer aliado inválido"),
    responsible_id: z.string().uuid("Selecciona el responsable"),
    status: z.enum(REFERRAL_MANUAL_STATUSES, "Estado inválido"),
    status_reason: optionalText(500, "El motivo no puede superar 500 caracteres"),
    notes: optionalText(1000, "Las notas no pueden superar 1000 caracteres")
  })
  .superRefine((value, ctx) => {
    if (value.referrer_kind === "customer" && !value.referrer_customer_id) {
      ctx.addIssue({ code: "custom", path: ["referrer_customer_id"], message: "Selecciona el cliente que refiere" });
    }
    if (value.referrer_kind === "allied_dealer" && !value.referrer_allied_dealer_id) {
      ctx.addIssue({ code: "custom", path: ["referrer_allied_dealer_id"], message: "Selecciona el dealer aliado que refiere" });
    }
    if (value.referrer_kind === "other" && (!value.referrer_name || value.referrer_name.length < 2)) {
      ctx.addIssue({ code: "custom", path: ["referrer_name"], message: "Escribe el nombre de quien refiere" });
    }
    if (value.referrer_customer_id && value.referrer_customer_id === value.referred_customer_id) {
      ctx.addIssue({ code: "custom", path: ["referred_customer_id"], message: "Quien refiere y el referido no pueden ser el mismo cliente" });
    }
    if (value.referrer_allied_dealer_id && value.referrer_allied_dealer_id === value.referred_allied_dealer_id) {
      ctx.addIssue({ code: "custom", path: ["referred_allied_dealer_id"], message: "Quien refiere y el referido no pueden ser el mismo dealer" });
    }
    if (value.status === "discarded" && (!value.status_reason || value.status_reason.length < 3)) {
      ctx.addIssue({ code: "custom", path: ["status_reason"], message: "Indica el motivo del descarte" });
    }
  });

export type ReferralInput = z.infer<typeof referralSchema>;

/**
 * Columnas del referido a partir del formulario validado: deja solo los vínculos que corresponden al tipo elegido, de
 * modo que cambiar de "Cliente" a "Otra persona" no arrastre el cliente anterior.
 */
export function referralColumns(input: ReferralInput) {
  return {
    referral_date: input.referral_date,
    referrer_kind: input.referrer_kind,
    referrer_customer_id: input.referrer_kind === "customer" ? input.referrer_customer_id : null,
    referrer_allied_dealer_id: input.referrer_kind === "allied_dealer" ? input.referrer_allied_dealer_id : null,
    // Para cliente y dealer aliado la base copia el nombre del registro vinculado.
    referrer_name: input.referrer_kind === "other" ? input.referrer_name ?? "" : "Pendiente",
    referrer_phone: input.referrer_kind === "other" ? input.referrer_phone : null,
    referred_kind: input.referred_kind,
    referred_name: input.referred_name,
    referred_phone: input.referred_phone,
    referred_customer_id: input.referred_customer_id,
    referred_allied_dealer_id: input.referred_kind === "dealer" ? input.referred_allied_dealer_id : null,
    responsible_id: input.responsible_id,
    notes: input.notes
  };
}

export const referralLinkSchema = z.object({
  referral_id: z.string().uuid("Referido inválido"),
  reservation_id: optionalUuid("Reserva inválida"),
  sale_order_id: optionalUuid("Venta inválida")
});

/** La fecha se compara con la de Santo Domingo, igual que en la base. */
export function referralDateError(referralDate: string, today: string): string | null {
  return referralDate > today ? "La fecha del referido no puede estar en el futuro" : null;
}

export type ReferralConversion = "sale" | "reservation" | "none";

/**
 * Conversión de un referido, sin duplicar: si generó reserva y venta cuenta una sola vez, como venta.
 */
export function referralConversion(referral: { reservation_id: string | null; sale_order_id: string | null }): ReferralConversion {
  if (referral.sale_order_id) return "sale";
  if (referral.reservation_id) return "reservation";
  return "none";
}

export const REFERRAL_CONVERSION_LABELS: Record<ReferralConversion, string> = {
  sale: "Venta",
  reservation: "Reserva",
  none: "Sin conversión"
};

const KNOWN_DB_CODES = new Set(["23514", "23503", "42501", "P0002"]);

/**
 * Mensaje para el usuario a partir de un error de la base. Los triggers de referidos levantan mensajes en español
 * pensados para mostrarse; las restricciones se traducen por su nombre y el resto se reemplaza por uno genérico.
 */
export function referralErrorMessage(error: { code?: string | null; message?: string | null } | null | undefined, fallback: string): string {
  if (!error) return fallback;
  const message = (error.message ?? "").trim();
  if (error.code === "23505") {
    if (message.includes("referrals_one_per_reservation_idx")) return "Esa reserva ya está relacionada con otro referido";
    if (message.includes("referrals_one_per_order_idx")) return "Esa venta ya está relacionada con otro referido";
    return fallback;
  }
  if (message.includes("referrals_not_self_")) return "Quien refiere y el referido no pueden ser el mismo";
  if (message.includes("referrals_discard_reason_check")) return "Indica el motivo del descarte";
  if (message.includes("referrals_referrer_link_check")) return "Indica quién refiere";
  if (error.code === "23503") return "El cliente, dealer, reserva o venta seleccionado no existe en este concesionario";
  if (error.code && KNOWN_DB_CODES.has(error.code) && message && !/row-level security|permission denied|violates/i.test(message)) {
    return message;
  }
  if (error.code === "42501") return "No tienes permiso para esta acción";
  return fallback;
}
