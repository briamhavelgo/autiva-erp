/**
 * Catálogo de talleres (`workshops`): cada empresa define los suyos, propios o externos.
 * Los límites coinciden con los CHECK de la tabla (migración `20261229100000_workshops_catalog.sql`).
 */
import { cleanExitText } from "@/lib/vehicle-exits";

export const WORKSHOP_KINDS = ["own", "external"] as const;

export type WorkshopKind = (typeof WORKSHOP_KINDS)[number];

export const WORKSHOP_KIND_LABELS: Record<WorkshopKind, string> = {
  own: "Propio",
  external: "Externo"
};

export function isWorkshopKind(value: string): value is WorkshopKind {
  return (WORKSHOP_KINDS as readonly string[]).includes(value);
}

/** Etiqueta en español; un tipo desconocido se muestra tal cual y vacío es «-». */
export function workshopKindLabel(kind: string | null | undefined): string {
  if (!kind) return "-";
  return WORKSHOP_KIND_LABELS[kind as WorkshopKind] ?? kind;
}

export const WORKSHOP_TEXT_LIMITS = {
  name: 120,
  contact: 120,
  phone: 40,
  email: 120,
  address: 200,
  specialty: 120,
  notes: 1000
} as const;

/** Motivos de un conduce que pueden llevar un taller (el resto no tiene taller). */
export const WORKSHOP_EXIT_REASONS = ["workshop", "paint"] as const;

export function reasonUsesWorkshop(reason: string | null | undefined): boolean {
  return (WORKSHOP_EXIT_REASONS as readonly string[]).includes(reason ?? "");
}

/**
 * Roles que administran el catálogo de talleres. Es más estricto que el permiso de escritura del módulo Taller
 * (que incluye al mecánico) y replica la política RLS de `workshops`.
 */
export const WORKSHOP_CATALOG_ROLES: readonly string[] = ["owner", "admin", "manager", "service"];

export function canManageWorkshops(role: string | null | undefined): boolean {
  return role != null && WORKSHOP_CATALOG_ROLES.includes(role);
}

export interface WorkshopInput {
  name: string;
  kind: WorkshopKind;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  specialty: string | null;
  notes: string | null;
  branchId: string | null;
}

export type WorkshopParse = { ok: true; value: WorkshopInput } | { ok: false; error: string };

function lengthError(label: string, value: string | null, max: number): string | null {
  return value !== null && value.length > max ? `${label} no puede superar ${max.toLocaleString("en-US")} caracteres` : null;
}

/**
 * Lee y valida los campos del formulario de un taller. Solo el nombre es obligatorio; el tipo es
 * «externo» si no se indica. Texto vacío se guarda como `null`.
 */
export function parseWorkshopForm(raw: Record<string, FormDataEntryValue | undefined>): WorkshopParse {
  const text = (key: string) => cleanExitText(typeof raw[key] === "string" ? (raw[key] as string) : null);
  const name = text("name");
  if (!name) return { ok: false, error: "El nombre del taller es obligatorio" };

  const kindRaw = text("kind") ?? "external";
  if (!isWorkshopKind(kindRaw)) return { ok: false, error: "El tipo de taller no es válido" };

  const contactName = text("contact_name");
  const phone = text("phone");
  const email = text("email");
  const address = text("address");
  const specialty = text("specialty");
  const notes = text("notes");
  const branchRaw = text("branch_id");

  const error = lengthError("El nombre", name, WORKSHOP_TEXT_LIMITS.name)
    ?? lengthError("El contacto", contactName, WORKSHOP_TEXT_LIMITS.contact)
    ?? lengthError("El teléfono", phone, WORKSHOP_TEXT_LIMITS.phone)
    ?? lengthError("El correo", email, WORKSHOP_TEXT_LIMITS.email)
    ?? lengthError("La dirección", address, WORKSHOP_TEXT_LIMITS.address)
    ?? lengthError("La especialidad", specialty, WORKSHOP_TEXT_LIMITS.specialty)
    ?? lengthError("Las notas", notes, WORKSHOP_TEXT_LIMITS.notes);
  if (error) return { ok: false, error };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "El correo del taller no es válido" };

  return {
    ok: true,
    // «none» es la opción «Sin sucursal» del selector (un valor vacío no es válido en el selector).
    value: { name, kind: kindRaw, contactName, phone, email, address, specialty, notes, branchId: branchRaw === "none" ? null : branchRaw }
  };
}

/**
 * Taller elegido en un conduce: solo aplica a taller o pintura y debe estar activo.
 * Devuelve el mensaje que lo impide, o `null` si está bien (o si no se eligió taller).
 */
export function exitWorkshopError(
  reason: string | null | undefined,
  workshop: { is_active: boolean } | null | undefined,
  workshopId: string | null | undefined
): string | null {
  if (!workshopId) return null;
  if (!reasonUsesWorkshop(reason)) return "El taller solo aplica a un movimiento de taller o de pintura.";
  if (!workshop) return "Taller no encontrado";
  if (!workshop.is_active) return "El taller no está activo.";
  return null;
}
