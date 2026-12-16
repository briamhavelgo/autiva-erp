// Conservación del expediente de debida diligencia (Norma General DGII 02-2018, art. 33): los documentos del
// cliente y sus representantes o beneficiarios finales se conservan 10 años. En vez de borrarse, se retiran con
// motivo; la base de datos impide el borrado físico antes del plazo.
export const RETENTION_YEARS = 10;
export const REMOVAL_REASON_MIN = 5;
export const REMOVAL_REASON_MAX = 300;

export const RETENTION_NOTICE = `Se conserva ${RETENTION_YEARS} años (Norma 02-2018, art. 33): al retirarlo deja de mostrarse en la ficha, pero queda guardado con su motivo.`;

export type RemovalReasonResult = { reason: string } | { error: string };

/** Valida el motivo de un retiro: obligatorio, sin espacios sobrantes y de longitud razonable. */
export function parseRemovalReason(value: unknown): RemovalReasonResult {
  const reason = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (reason.length < REMOVAL_REASON_MIN) return { error: `Escribe el motivo del retiro (mínimo ${REMOVAL_REASON_MIN} caracteres)` };
  if (reason.length > REMOVAL_REASON_MAX) return { error: `El motivo es demasiado largo (máximo ${REMOVAL_REASON_MAX} caracteres)` };
  return { reason };
}
