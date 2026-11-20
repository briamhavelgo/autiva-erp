// Adjuntos de una reclamación (fotos y documentos): mismas reglas que la evidencia de los acuerdos del CRM.
export const MAX_CLAIM_ATTACHMENT_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

/** Valida metadatos antes de crear una URL de carga. Devuelve el error o null. */
export function validateClaimAttachmentMetadata(input: { name: string; type: string; size: number }): string | null {
  if (!input.name.trim()) return "El archivo debe tener un nombre.";
  if (input.size <= 0) return "El archivo está vacío.";
  if (input.size > MAX_CLAIM_ATTACHMENT_BYTES) return "El archivo supera el máximo de 10 MB.";
  if (!ALLOWED_MIME.has(input.type)) return "Solo se aceptan PDF, JPEG, PNG o WEBP.";
  return null;
}

/** Valida tipo, tamaño y firma real del archivo. Devuelve el error o null. */
export function validateClaimAttachment(input: { name: string; type: string; size: number; bytes: Uint8Array }): string | null {
  const metadataError = validateClaimAttachmentMetadata(input);
  if (metadataError) return metadataError;
  if (input.type === "application/pdf" && !startsWith(input.bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "El archivo no contiene una firma PDF válida.";
  if (input.type === "image/jpeg" && !startsWith(input.bytes, [0xff, 0xd8, 0xff])) return "El archivo no contiene una imagen JPEG válida.";
  if (input.type === "image/png" && !startsWith(input.bytes, [0x89, 0x50, 0x4e, 0x47])) return "El archivo no contiene una imagen PNG válida.";
  if (input.type === "image/webp") {
    const riff = startsWith(input.bytes, [0x52, 0x49, 0x46, 0x46]);
    const webp = input.bytes[8] === 0x57 && input.bytes[9] === 0x45 && input.bytes[10] === 0x42 && input.bytes[11] === 0x50;
    if (!riff || !webp) return "El archivo no contiene una imagen WEBP válida.";
  }
  return null;
}

/** Nombre seguro para guardar en el almacenamiento: sin rutas ni caracteres raros. */
export function safeClaimFileName(name: string): string {
  const base = name.split("/").pop() ?? "archivo";
  const cleaned = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-100);
  return cleaned || "archivo";
}

export function claimAttachmentPath(dealerId: string, claimId: string, fileId: string, fileName: string): string {
  return `${dealerId}/${claimId}/${fileId}-${safeClaimFileName(fileName)}`;
}
