import { z } from "zod";
import { validateDocument } from "@/lib/document-validation";
import type { ActionResult } from "@/lib/use-toast-action";

// Alta rápida de proveedores desde Cuentas por pagar y desde el registro de facturas de gasto (606).
// Pide lo que exige el 606: nombre, tipo de identificación y número validado con su dígito verificador.
// Quién puede escribir en `suppliers` lo impone la base (`20261201170000_suppliers_finance_write.sql`).

export type SupplierDocumentType = "rnc" | "cedula";

export interface QuickSupplier {
  id: string;
  name: string;
  /** Solo dígitos, sin guiones. */
  document: string;
  documentType: SupplierDocumentType;
}

export interface QuickSupplierResult extends ActionResult {
  supplier?: QuickSupplier;
  /** Ya existe un proveedor con ese RNC o cédula: se ofrece usarlo en vez de crear otro. */
  existing?: QuickSupplier;
}

/** Quita guiones, espacios y cualquier otro carácter que no sea un dígito. */
export function normalizeSupplierDocument(value: string): string {
  return value.replace(/\D/g, "");
}

/** `suppliers` guarda solo el número: 11 dígitos es cédula y el resto RNC. */
export function inferSupplierDocumentType(digits: string): SupplierDocumentType {
  return digits.length === 11 ? "cedula" : "rnc";
}

export function toQuickSupplier(row: { id: string; name: string; rnc: string | null }): QuickSupplier {
  const document = normalizeSupplierDocument(row.rnc ?? "");
  return { id: row.id, name: row.name, document, documentType: inferSupplierDocumentType(document) };
}

const optionalText = (max: number, label: string) =>
  z.string().trim().max(max, `${label} no puede superar ${max} caracteres`);

export const quickSupplierSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Escribe el nombre del proveedor (mínimo 2 letras)")
    .max(120, "El nombre no puede superar 120 caracteres"),
  document_type: z.enum(["rnc", "cedula"], { message: "Elige RNC o cédula" }),
  document: z.string().trim().min(1, "Escribe el RNC o la cédula del proveedor"),
  phone: optionalText(40, "El teléfono"),
  email: optionalText(120, "El correo").refine((value) => value === "" || z.string().email().safeParse(value).success, "El correo no es válido")
});

export type QuickSupplierInput =
  | { ok: true; data: { name: string; document: string; documentType: SupplierDocumentType; phone: string | null; email: string | null } }
  | { ok: false; error: string };

/** Valida los datos del formulario y devuelve el número normalizado y verificado. */
export function parseQuickSupplier(raw: Record<string, unknown>): QuickSupplierInput {
  const parsed = quickSupplierSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" };

  const { document_type: documentType } = parsed.data;
  const document = normalizeSupplierDocument(parsed.data.document);
  const expectedLength = documentType === "cedula" ? 11 : 9;
  if (document.length !== expectedLength) {
    return {
      ok: false,
      error: documentType === "cedula" ? "La cédula debe tener 11 dígitos" : "El RNC debe tener 9 dígitos"
    };
  }
  if (!validateDocument(document, documentType).verified) {
    return {
      ok: false,
      error: documentType === "cedula" ? "La cédula no es válida: revisa el dígito verificador" : "El RNC no es válido: revisa el dígito verificador"
    };
  }

  return {
    ok: true,
    data: {
      name: parsed.data.name,
      document,
      documentType,
      phone: parsed.data.phone || null,
      email: parsed.data.email || null
    }
  };
}

/** Busca un proveedor con el mismo documento, aunque el existente lo tenga escrito con guiones. */
export function findSupplierByDocument<T extends { rnc: string | null }>(rows: T[], document: string): T | null {
  return rows.find((row) => normalizeSupplierDocument(row.rnc ?? "") === document) ?? null;
}

export function quickSupplierErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
  fallback: string
): string {
  if (!error) return fallback;
  if (error.code === "42501") return "Tu rol no puede crear proveedores. Pídeselo a finanzas, gerencia, administración o al propietario.";
  return fallback;
}
