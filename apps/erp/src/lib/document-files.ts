const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;

const ALLOWED_DOCUMENT_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "text/csv"
]);

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

export function validateDocumentFile(input: {
  name: string;
  type: string;
  size: number;
  bytes: Uint8Array;
}): string | null {
  if (!input.name.trim()) return "El archivo debe tener un nombre.";
  if (input.size <= 0) return "El archivo está vacío.";
  if (input.size > MAX_DOCUMENT_BYTES) return "El archivo supera el máximo de 10 MB.";
  if (!ALLOWED_DOCUMENT_MIME.has(input.type)) return "Tipo de archivo no permitido.";

  if (input.type === "application/pdf" && !startsWith(input.bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return "El archivo no contiene una firma PDF válida.";
  }
  if (input.type === "image/jpeg" && !startsWith(input.bytes, [0xff, 0xd8, 0xff])) {
    return "El archivo no contiene una imagen JPEG válida.";
  }
  if (input.type === "image/png" && !startsWith(input.bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return "El archivo no contiene una imagen PNG válida.";
  }
  // shortcut: checks ZIP magic only; inspect package entries before server-side parsing/rendering.
  if (
    (input.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      || input.type === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    && !startsWith(input.bytes, [0x50, 0x4b, 0x03, 0x04])
  ) {
    return "El archivo no contiene una firma ZIP válida.";
  }
  if (input.type === "image/webp") {
    const riff = startsWith(input.bytes, [0x52, 0x49, 0x46, 0x46]);
    const webp = input.bytes[8] === 0x57 && input.bytes[9] === 0x45 && input.bytes[10] === 0x42 && input.bytes[11] === 0x50;
    if (!riff || !webp) return "El archivo no contiene una imagen WEBP válida.";
  }

  return null;
}
