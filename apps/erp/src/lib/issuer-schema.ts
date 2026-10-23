import { z } from "zod";
import { validateDocument, type DocumentKind } from "./document-validation";

/** Datos fiscales mínimos del emisor; se usan en /setup y /settings. */
export const issuerSchema = z.object({
  name: z.string().trim().min(2, "Nombre comercial requerido"),
  legal_name: z.string().trim().min(2, "Razón social requerida"),
  document_type: z.enum(["rnc", "cedula"]),
  document: z.string().trim().transform((value) => value.replace(/\D/g, "")),
  address: z.string().trim().min(5, "Dirección requerida"),
  phone: z
    .string()
    .trim()
    .refine((value) => value.split(" / ").every((phone) => phone.length >= 7), "Teléfono inválido")
    .transform((value) => value.split(" / ").map((phone) => phone.replace(/\D/g, "")).join(" / ")),
  email: z.string().trim().email("Correo electrónico inválido")
}).superRefine((value, ctx) => {
  if (!validateDocument(value.document, value.document_type as DocumentKind).verified) {
    ctx.addIssue({
      code: "custom",
      path: ["document"],
      message: value.document_type === "rnc" ? "RNC inválido" : "Cédula inválida"
    });
  }
});
