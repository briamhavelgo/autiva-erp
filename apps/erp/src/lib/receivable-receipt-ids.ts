import { createHash } from "node:crypto";

/**
 * Identificador estable de cada línea de un recibo, derivado del recibo y de su posición. Reintentar el mismo recibo
 * (por un corte de red, por ejemplo) produce los mismos ids y la base lo reconoce en vez de duplicarlo.
 * Solo para el servidor: usa `node:crypto`.
 */
export function receiptLineId(receiptId: string, index: number): string {
  const hex = createHash("sha256").update(`receipt-line:${receiptId}:${index}`).digest("hex").slice(0, 32).split("");
  hex[12] = "4"; // versión 4
  hex[16] = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16); // variante RFC 4122
  const value = hex.join("");
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20, 32)}`;
}
