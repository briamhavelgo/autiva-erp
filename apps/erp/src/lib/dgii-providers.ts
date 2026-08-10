import { validateCedula, validateRnc } from "dgii-ts/validators";

export type DocumentKind = "cedula" | "rnc";
export type VerificationResult = { verified: boolean; reason?: string };

export async function verifyDocument(document: string, kind: DocumentKind): Promise<VerificationResult> {
  const valid = kind === "cedula" ? validateCedula(document).valid : validateRnc(document).valid;
  if (!valid) return { verified: false, reason: `Formato de ${kind} inválido` };

  const url = (process.env.DOMINICAN_TECHNOLOGY_API_URL ?? "https://api-dgii.dominicantechnology.com").replace(/\/$/, "");
  const response = await fetch(`${url}/api/v1/rnc/${document}`, { signal: AbortSignal.timeout(10000) });
  if (response.status === 404) return { verified: false, reason: `${kind} no encontrada en el registro` };
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    const wait = retryAfter ? ` Intenta de nuevo en ${retryAfter} segundos.` : " Intenta de nuevo más tarde.";
    throw new Error(`Dominican Technology alcanzó el límite de consultas por IP.${wait}`);
  }
  if (!response.ok) throw new Error(`Dominican Technology respondió HTTP ${response.status}`);

  const body = await response.json();
  const verified = body?.exito === true && (kind === "cedula" ? Boolean(body?.cedula?.cedula) : Boolean(body?.data?.rnc));
  return { verified, reason: verified ? undefined : `${kind} no encontrada en el registro` };
}
