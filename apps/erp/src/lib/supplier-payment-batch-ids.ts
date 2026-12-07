import { createHash } from "node:crypto";

/**
 * Id del pago de cada factura de un lote, derivado del id del lote y de la cuenta por pagar. Así un reintento del mismo
 * envío (doble clic, red caída) produce los mismos ids y `record_supplier_batch_payment` lo reconoce como el mismo lote.
 */
export function batchPaymentId(batchId: string, payableId: string): string {
  const bytes = createHash("sha256").update(`supplier-batch:${batchId}:${payableId}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}
