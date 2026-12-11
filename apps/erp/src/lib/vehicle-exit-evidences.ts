import { claimAttachmentPath, validateClaimAttachment } from "@/lib/claim-attachments";

/**
 * Fotos de un conduce de salida (`vehicle_exit_evidences`): varias a la salida y varias al regreso.
 * Bucket privado, solo imágenes; los límites repiten los de la base (trigger `enforce_vehicle_exit_evidence`).
 */
export const EXIT_EVIDENCE_BUCKET = "vehicle-exit-evidences";
export const MAX_EVIDENCES_PER_PHASE = 10;
/** Tope de bytes por envío: la Server Action admite 11 MB de cuerpo (`bodySizeLimit` en `next.config.ts`). */
export const MAX_EVIDENCE_BATCH_BYTES = 10 * 1024 * 1024;

export const EXIT_EVIDENCE_PHASES = ["out", "return"] as const;
export type ExitEvidencePhase = (typeof EXIT_EVIDENCE_PHASES)[number];

export const EXIT_EVIDENCE_PHASE_LABELS: Record<ExitEvidencePhase, string> = {
  out: "A la salida",
  return: "Al regreso"
};

export function isExitEvidencePhase(value: string): value is ExitEvidencePhase {
  return (EXIT_EVIDENCE_PHASES as readonly string[]).includes(value);
}

export interface ExitEvidenceFile {
  name: string;
  type: string;
  size: number;
  bytes: Uint8Array;
}

/** Valida un envío de fotos: cantidad, tamaño total y tipo/firma real de cada imagen. Devuelve el error o `null`. */
export function validateExitEvidenceBatch(files: ExitEvidenceFile[], alreadySaved: number): string | null {
  if (files.length === 0) return "Elige al menos una foto.";
  if (alreadySaved + files.length > MAX_EVIDENCES_PER_PHASE) {
    const room = Math.max(0, MAX_EVIDENCES_PER_PHASE - alreadySaved);
    return room === 0
      ? `Ya hay ${MAX_EVIDENCES_PER_PHASE} fotos en esta etapa, que es el máximo.`
      : `Solo caben ${room} foto${room === 1 ? "" : "s"} más en esta etapa (máximo ${MAX_EVIDENCES_PER_PHASE}).`;
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (total > MAX_EVIDENCE_BATCH_BYTES) return "Las fotos de un mismo envío no pueden superar 10 MB en total. Envía menos fotos a la vez.";
  for (const file of files) {
    if (file.type === "application/pdf") return `«${file.name}»: aquí solo se aceptan fotos (JPG, PNG o WEBP).`;
    const invalid = validateClaimAttachment(file);
    if (invalid) return `«${file.name}»: ${invalid}`;
  }
  return null;
}

/** Ruta del archivo: <dealer_id>/<conduce_id>/<archivo>; la política de storage y el trigger la exigen así. */
export function exitEvidencePath(dealerId: string, exitId: string, fileId: string, fileName: string): string {
  return claimAttachmentPath(dealerId, exitId, fileId, fileName);
}
