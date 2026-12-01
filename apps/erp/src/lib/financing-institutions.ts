import { z } from "zod";

// Financieras que se agregan al catálogo desde el formulario de venta. Las reglas de quién puede las impone la base
// (`20261130100000_financing_entities_insert_sales_roles.sql`): gerencia y ventas solo crean financieras, no bancos.

export const financingInstitutionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Escribe el nombre de la financiera (mínimo 2 letras)")
    .max(80, "El nombre no puede superar 80 caracteres")
});

/** Mismo criterio de unicidad que la base: sin importar mayúsculas ni espacios de los extremos. */
export function sameInstitutionName(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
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
