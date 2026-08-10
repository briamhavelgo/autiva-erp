import { validateCedula, validateRnc } from "dgii-ts/validators";

export type DocumentKind = "cedula" | "rnc";
export type ValidationResult = { verified: boolean; reason?: string };

export function validateDocument(document: string, kind: DocumentKind): ValidationResult {
  const valid = kind === "cedula" ? validateCedula(document).valid : validateRnc(document).valid;
  if (!valid) return { verified: false, reason: `Formato de ${kind} inválido` };
  return { verified: true };
}
