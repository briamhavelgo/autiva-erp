import { z } from "zod";
import { validateDocument } from "@/lib/document-validation";
import type { ActionResult } from "@/lib/use-toast-action";

// Financieras que se agregan al catálogo desde el formulario de venta. Las reglas de quién puede las impone la base
// (`20261130100000_financing_entities_insert_sales_roles.sql`): gerencia y ventas solo crean financieras, no bancos.
// Reactivar una desactivada pasa por el RPC `reactivate_financing_entity`
// (`20261214111500_financing_entities_reactivate.sql`), con los mismos roles.

/** La financiera tal como la necesita el selector de la venta. */
export interface QuickFinancingInstitution {
  id: string;
  name: string;
}

export interface FinancingInstitutionResult extends ActionResult {
  /** La financiera recién creada o reactivada, para dejarla seleccionada. */
  institution?: QuickFinancingInstitution;
  /** Ya existe una con ese nombre, pero desactivada: no aparece en el selector y se ofrece reactivarla. */
  inactive?: QuickFinancingInstitution;
}

export const financingInstitutionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Escribe el nombre de la financiera (mínimo 2 letras)")
    .max(80, "El nombre no puede superar 80 caracteres"),
  // Opcional: sale en los documentos de la venta como RNC del acreedor.
  rnc: z.string().trim().max(30, "El RNC no puede superar 30 caracteres").optional()
});

/** Quita guiones, espacios y cualquier otro carácter que no sea un dígito. */
export function normalizeInstitutionRnc(value: string): string {
  return value.replace(/\D/g, "");
}

export type FinancingInstitutionInput =
  | { ok: true; data: { name: string; rnc: string | null } }
  | { ok: false; error: string };

/**
 * Valida lo que pide el diálogo. El RNC es opcional; si se escribe, se guarda solo el número (sin guiones) y se
 * verifica igual que el de un proveedor: 9 dígitos y dígito verificador.
 */
export function parseFinancingInstitution(raw: { name: unknown; rnc?: unknown }): FinancingInstitutionInput {
  const parsed = financingInstitutionSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  if (!parsed.data.rnc) return { ok: true, data: { name: parsed.data.name, rnc: null } };

  const rnc = normalizeInstitutionRnc(parsed.data.rnc);
  if (rnc.length !== 9) return { ok: false, error: "El RNC debe tener 9 dígitos" };
  if (!validateDocument(rnc, "rnc").verified) return { ok: false, error: "El RNC no es válido: revisa el dígito verificador" };

  return { ok: true, data: { name: parsed.data.name, rnc } };
}

/** Mismo criterio de unicidad que la base: sin importar mayúsculas ni espacios de los extremos. */
export function sameInstitutionName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Busca en el catálogo la financiera que choca con un nombre, con el mismo criterio que el índice único. */
export function findInstitutionByName<T extends { name: string }>(rows: readonly T[], name: string): T | null {
  return rows.find((row) => sameInstitutionName(row.name, name)) ?? null;
}

/** Aviso cuando el nombre choca con una financiera desactivada: se dice qué pasa y que se puede reactivar. */
export function inactiveInstitutionMessage(name: string): string {
  return `«${name}» ya existe en el catálogo, pero está desactivada. Reactívala para usarla en esta venta.`;
}

export function financingInstitutionErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  if (error.code === "23505") return "Ya existe una financiera con ese nombre";
  if (error.code === "42501") return "Tu rol no puede agregar financieras";
  return fallback;
}

export function reactivateInstitutionErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  if (error.code === "42501") return "Tu rol no puede reactivar financieras";
  if (error.code === "P0002") return "Esa financiera ya no está en el catálogo. Agrégala de nuevo.";
  return fallback;
}
